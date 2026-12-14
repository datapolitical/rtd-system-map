#!/usr/bin/env python3
"""Stall watchdog for opencode jobs (run on the Mac by run-job.sh).

Job 463 (2026-12-13): opencode launched 03:48:49, first model event 04:02:31,
then ~3-minute gaps; real tool time ~2 min, and it burned its 30-min limit
unfinished. So: if no new event lands in stream.jsonl for --stall-sec while
no tool is running, kill the opencode process (by the PID we started, never
by name) and resume the same session with a short continue prompt. At most
--max-restarts times (default 1; Chris 2026-12-13, slots). If the resumed run goes silent
again, the child is stopped and the exit code is STALLED_RC (98): mac-job ends the job as stalled.

A long-running tool is not a stall: while the newest tool part in the stream
is still running/pending, the clock resets. Silence before the first event
(startup stall) counts too.

CLI: stall_watchdog.py --stream F --restarts-file F --stall-sec N
       [--poll-sec F] [--max-restarts N] [--prompt-file F] [--resume-prompt T] [--stdin-file F]
       -- CMD...   CMD may contain {PROMPT} and {SESSION_ARGS} placeholders ({PROMPT} is left out when the prompt is empty).
--stdin-file F: the first run reads its prompt from F on stdin (the GitHub job.yml way, where the prompt is too big for an
argument); a restart gets no stdin and the resume prompt as {PROMPT}. SIGTERM stops the child, then exits 143 (job.yml's time limit).
Exits with the child's exit code (of the last run).
"""
import argparse, json, os, shlex, signal, subprocess, sys, time

STALLED_RC = 98   # the run went silent again after its restart(s): mac-job records the job as stalled

RESUME_PROMPT = ("Continue where you left off. The previous run stalled with "
                 "no output for several minutes; it was stopped and this "
                 "session resumed. Pick up the task from where it left off, "
                 "re-checking any step you were mid-way through.")


def log(msg):
    print(f"== {time.strftime('%F %T')} stall-watchdog: {msg}", flush=True)


def tool_running(stream_path):
    """True when the last tool part in the stream is still running/pending."""
    try:
        with open(stream_path, "rb") as f:
            f.seek(0, os.SEEK_END)
            size = f.tell()
            f.seek(max(0, size - 262144))
            tail = f.read().decode(errors="replace")
    except OSError:
        return False
    last = None
    for line in tail.splitlines():
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        part = ev.get("part") or {}
        if part.get("type") == "tool":
            last = part
    if last is None:
        return False
    return (last.get("state") or {}).get("status") in ("running", "pending")


def last_session_id(stream_path):
    sid = None
    try:
        with open(stream_path, errors="replace") as f:
            for line in f:
                try:
                    ev = json.loads(line)
                except ValueError:
                    continue
                if ev.get("sessionID"):
                    sid = ev["sessionID"]
    except OSError:
        pass
    return sid


def build_cmd(template, prompt, session_args):
    out = []
    for a in template:
        if a == "{PROMPT}" and not prompt:
            continue
        if a == "{SESSION_ARGS}":
            out.extend(shlex.split(session_args))
        else:
            out.append(a.replace("{PROMPT}", prompt).replace("{SESSION_ARGS}", session_args))
    return out


def stop_child(child, grace_sec):
    """TERM the child's process group, KILL after grace_sec; only the PID we started."""
    try:
        os.killpg(child.pid, signal.SIGTERM)
    except (ProcessLookupError, PermissionError):
        child.terminate()
    try:
        child.wait(timeout=grace_sec)
    except subprocess.TimeoutExpired:
        log(f"PID {child.pid} did not stop in {grace_sec}s; killing it")
        try:
            os.killpg(child.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            child.kill()
        child.wait()


_current = {"child": None}      # the child being watched, for the SIGTERM handler


def on_term(signum, frame):
    """The caller's time limit (TERM): stop the child we started, then exit 128+signal. Never leaves opencode behind."""
    child = _current["child"]
    if child is not None and child.poll() is None:
        log(f"signal {signum}: stopping PID {child.pid}")
        stop_child(child, 10)
    sys.exit(128 + signum)


def run_with_watchdog(template, stream_path, restarts_file, stall_sec=240,
                      poll_sec=10, max_restarts=1, prompt="", resume_prompt=RESUME_PROMPT,
                      env=None, grace_sec=10, stdin_file=None):
    """Run template (list, may contain {PROMPT}/{SESSION_ARGS}); restart on stall.
    Returns the last child's exit code. stall_sec<=0 disables the watchdog."""
    restarts = 0
    session_args = ""
    this_prompt = prompt
    while True:
        cmd = build_cmd(template, this_prompt, session_args)
        log(f"starting: {shlex.join(cmd)[:200]}"
            + (f" (restart {restarts})" if restarts else ""))
        with open(stream_path, "ab") as out:
            stdin = open(stdin_file, "rb") if (stdin_file and not restarts) else subprocess.DEVNULL
            try:
                child = subprocess.Popen(cmd, stdin=stdin, stdout=out,
                                         stderr=subprocess.STDOUT, env=env,
                                         start_new_session=True)
            finally:
                if stdin is not subprocess.DEVNULL:
                    stdin.close()
            _current["child"] = child
            try:
                last_size = os.path.getsize(stream_path) if os.path.exists(stream_path) else 0
            except OSError:
                last_size = 0
            last_change = time.time()   # startup silence counts as stall time
            stalled = False
            gave_up = False
            while True:
                rc = child.poll()
                if rc is not None:
                    break
                try:
                    size = os.path.getsize(stream_path)
                except OSError:
                    size = 0
                if size != last_size:
                    last_size = size
                    last_change = time.time()
                elif stall_sec > 0 and time.time() - last_change >= stall_sec:
                    if tool_running(stream_path):
                        last_change = time.time()   # a tool is running: not a stall
                    elif restarts < max_restarts:
                        stalled = True
                        break
                    else:                       # silent again after its restart(s): end the job as stalled
                        gave_up = True
                        break
                time.sleep(poll_sec)
            if gave_up:
                log(f"no stream event for {int(time.time()-last_change)}s and no tool running, "
                    f"after {restarts} restart(s); stopping PID {child.pid}: the job ends as stalled")
                stop_child(child, grace_sec)
                return STALLED_RC
            if stalled:
                sid = last_session_id(stream_path)
                log(f"no stream event for {int(time.time()-last_change)}s and no tool "
                    f"running; stopping PID {child.pid} and resuming"
                    + (f" session {sid}" if sid else " the last session (--continue)"))
                stop_child(child, grace_sec)
                restarts += 1
                with open(restarts_file, "w") as f:
                    f.write(str(restarts))
                session_args = f"--session {sid}" if sid else "--continue"
                this_prompt = resume_prompt
                log(f"restart {restarts} of {max_restarts}; resuming with {session_args}")
                continue
            return child.returncode if child.returncode is not None else 0


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--stream", required=True)
    ap.add_argument("--restarts-file", required=True)
    ap.add_argument("--stall-sec", type=float, default=240)
    ap.add_argument("--poll-sec", type=float, default=10)
    ap.add_argument("--max-restarts", type=int, default=1)
    ap.add_argument("--grace-sec", type=float, default=10)
    ap.add_argument("--prompt-file")
    ap.add_argument("--resume-prompt", default=RESUME_PROMPT)
    ap.add_argument("--stdin-file")
    a, cmd = ap.parse_known_args(argv)
    if "--" in cmd:
        cmd = cmd[cmd.index("--") + 1:]
    prompt = open(a.prompt_file).read() if a.prompt_file else ""
    signal.signal(signal.SIGTERM, on_term)
    return run_with_watchdog(cmd, a.stream, a.restarts_file, stall_sec=a.stall_sec,
                             poll_sec=a.poll_sec, max_restarts=a.max_restarts,
                             prompt=prompt, resume_prompt=a.resume_prompt,
                             grace_sec=a.grace_sec, stdin_file=a.stdin_file)


if __name__ == "__main__":
    sys.exit(main())
