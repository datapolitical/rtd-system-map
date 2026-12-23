// Advance only the real-time clock (not monotonic) for a process tree, so a
// return visit can be measured with the browser's clock moved forward while
// its cache and service-worker storage stay on disk (issue #1229).
//
//   FAKE_OFFSET_SECS=86400 LD_PRELOAD=./faketime.so chromium ...
//
// Or keep one browser running and move its clock by rewriting the file named
// by FAKE_OFFSET_FILE (the shim re-reads it at most every 25 ms):
//
//   FAKE_OFFSET_FILE=./offset LD_PRELOAD=./faketime.so chromium ...
#define _GNU_SOURCE
#include <dlfcn.h>
#include <fcntl.h>
#include <stdlib.h>
#include <string.h>
#include <sys/time.h>
#include <time.h>
#include <unistd.h>

static long env_offset(void) {
  const char *s = getenv("FAKE_OFFSET_SECS");
  return s ? strtol(s, NULL, 10) : 0;
}

static long file_offset(const char *path, long previous) {
  int fd = open(path, O_RDONLY | O_CLOEXEC);
  if (fd < 0) return previous;
  char buf[32];
  ssize_t n = read(fd, buf, sizeof(buf) - 1);
  close(fd);
  if (n <= 0) return previous;
  buf[n] = '\0';
  char *end = NULL;
  long v = strtol(buf, &end, 10);
  if (end == buf) return previous;
  return v;
}

// Read the current offset from the file (or the constant env var), caching
// the file value for a short interval so hot clock calls stay cheap.
static long offset(void) {
  const char *path = getenv("FAKE_OFFSET_FILE");
  if (!path || !*path) return env_offset();
  static long cached = 0;
  static long last_ms = -1;
  static int (*real_clock_gettime)(clockid_t, struct timespec *) = NULL;
  if (!real_clock_gettime) real_clock_gettime = dlsym(RTLD_NEXT, "clock_gettime");
  struct timespec mono;
  if (real_clock_gettime && real_clock_gettime(CLOCK_MONOTONIC, &mono) == 0) {
    long now_ms = (long)mono.tv_sec * 1000 + mono.tv_nsec / 1000000;
    long seen = __atomic_load_n(&last_ms, __ATOMIC_RELAXED);
    if (seen < 0 || now_ms - seen >= 25) {
      if (__atomic_compare_exchange_n(&last_ms, &seen, now_ms, 0, __ATOMIC_RELAXED, __ATOMIC_RELAXED)) {
        long v = file_offset(path, __atomic_load_n(&cached, __ATOMIC_RELAXED));
        __atomic_store_n(&cached, v, __ATOMIC_RELAXED);
      }
    }
    return __atomic_load_n(&cached, __ATOMIC_RELAXED);
  }
  return file_offset(path, cached);
}

int clock_gettime(clockid_t clk, struct timespec *ts) {
  static int (*real)(clockid_t, struct timespec *) = NULL;
  if (!real) real = dlsym(RTLD_NEXT, "clock_gettime");
  int r = real(clk, ts);
  if (r == 0 && (clk == CLOCK_REALTIME || clk == CLOCK_REALTIME_COARSE)) ts->tv_sec += offset();
  return r;
}

int gettimeofday(struct timeval *tv, void *tz) {
  static int (*real)(struct timeval *, void *) = NULL;
  if (!real) real = dlsym(RTLD_NEXT, "gettimeofday");
  int r = real(tv, tz);
  if (r == 0 && tv) tv->tv_sec += offset();
  return r;
}

time_t time(time_t *t) {
  static time_t (*real)(time_t *) = NULL;
  if (!real) real = dlsym(RTLD_NEXT, "time");
  time_t v = real(t);
  v += offset();
  if (t) *t = v;
  return v;
}
