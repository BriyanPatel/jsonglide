// The way from the page to jq, in place of its main.c. The document is read once and stays, so that
// one filter after the other can run on it. Results go to the standard output, which jq.js takes.

#include <errno.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include "jq.h"
#include "jv.h"
#include "jv_alloc.h"
#include "oniguruma.h"

#define EXPORT(name) __attribute__((export_name(name)))
#define IMPORT(name) __attribute__((import_module("page"), import_name(name)))

enum { COMPILE = 1, FAILED = 2, STOPPED = 3, MESSAGE = 4, BROKEN = 5 };
// `input` is the number of the value the filter was at, or -1.
IMPORT("says") void says(int kind, int input, const char *text, int size);
// What to do with one more result: 0 end, 1 print it, 2 only count it.
IMPORT("wants") int wants(void);

// Takes the place of the one in the C library, which grows the memory by 64 KB each time. The larger
// the memory is, the longer that takes, and a document of 100 MB would need most of its time for it.
void *sbrk(intptr_t more) {
  static size_t end;
  size_t size = (size_t)__builtin_wasm_memory_size(0) << 16;
  if (!end) end = size;
  if (more < 0) abort();
  if ((size_t)more > size - end) {
    size_t pages = ((size_t)more - (size - end) + 0xFFFF) >> 16, some = size >> 19;
    if (__builtin_wasm_memory_grow(0, some > pages ? some : pages) == (size_t)-1 && __builtin_wasm_memory_grow(0, pages) == (size_t)-1) { errno = ENOMEM; return (void *)-1; }
  }
  void *was = (void *)end;
  end += more;
  return was;
}

static void say(int kind, int input, jv text) {
  says(kind, input, jv_string_value(text), jv_string_length_bytes(jv_copy(text)));
  jv_free(text);
}

// ---- the document

static jv inputs;
static jv_parser *parser;

// What jq cannot keep, counted in the text itself, which comes in pieces.
static struct {
  int in_text, escaped, hex, code, in_number;
  unsigned char *high;           // the digits of \uD83D while its other half is still to come
  int size, digits, kept;        // of the number: letters, digits that count, and those up to the last that is not 0
  int exponent, fraction, zeros;
  char number[1200];
} at;
static struct { unsigned numbers, rounded, rewritten, lost, halves; } facts;

static void number_ends(void) {
  at.in_number = 0;
  facts.numbers++;
  if (at.kept > 17) facts.rounded++;
  // jq writes a number as decNumber does, which changes only those with an exponent or many zeros.
  if (!at.exponent && !(at.zeros > 5) && at.size < 300) return;
  if (at.size >= (int)sizeof at.number) { facts.rewritten++; return; }
  at.number[at.size] = 0;
  jv n = jv_number_with_literal(at.number);
  const char *text = jv_number_has_literal(n) ? jv_number_get_literal(n) : 0;
  if (!text) facts.lost++;
  else if (strcmp(text, at.number)) facts.rewritten++;
  jv_free(n);
}

// jq refuses the whole text when the first half of a letter stands alone, so that is changed to what
// jq makes of the second half alone.
static void half(void) { memcpy(at.high, "fffd", 4); at.high = 0; facts.halves++; }

// A piece never ends between two halves, jq.js sees to that.
static void look(unsigned char *p, int n) {
  for (int i = 0; i < n; i++) {
    unsigned char c = p[i];
    if (at.in_text) {
      if (at.hex) {
        at.code = at.code * 16 + (c <= '9' ? c - '0' : (c | 32) - 'a' + 10);
        if (--at.hex) continue;
        int high = at.code >= 0xD800 && at.code < 0xDC00, low = at.code >= 0xDC00 && at.code < 0xE000;
        if (at.high && !low) half();
        if (low && !at.high) facts.halves++;
        at.high = high ? p + i - 3 : 0;
      } else if (at.escaped) {
        at.escaped = 0;
        if (c == 'u') { at.hex = 4; at.code = 0; } else if (at.high) half();
      } else if (c == '\\') at.escaped = 1;
      else {
        if (at.high) half();
        if (c == '"') at.in_text = 0;
      }
      continue;
    }
    if (at.in_number) {
      int digit = c >= '0' && c <= '9';
      if (digit || c == '.' || c == '-' || c == '+' || c == 'e' || c == 'E') {
        if (at.size < (int)sizeof at.number) at.number[at.size] = c;
        at.size++;
        if (c == '.') at.fraction = 1;
        else if (c == 'e' || c == 'E') at.exponent = 1;
        else if (digit && !at.exponent) {
          if (c != '0') at.kept = ++at.digits; else if (at.digits) at.digits++; else if (at.fraction) at.zeros++;
        }
        continue;
      }
      number_ends();
    }
    if (c == '"') at.in_text = 1;
    else if (c == '-' || (c >= '0' && c <= '9')) {
      at.in_number = at.size = 1;
      at.number[0] = c;
      at.exponent = at.fraction = at.zeros = 0;
      at.digits = at.kept = c > '0';
    }
  }
}

EXPORT("room") char *room(int n) { return malloc(n); }

// Takes one more piece of the document. Answers 0 when it cannot be read.
EXPORT("feed") int feed(char *text, int n, int last) {
  if (!parser) {
    onig_set_parse_depth_limit(1024);   // as main.c does
    parser = jv_parser_new(0);
    inputs = jv_array();
  }
  look((unsigned char *)text, n);
  jv_parser_set_buf(parser, text, n, !last);
  jv v;
  while (jv_is_valid(v = jv_parser_next(parser))) inputs = jv_array_append(inputs, v);
  free(text);
  int good = !jv_invalid_has_msg(jv_copy(v));
  if (good) jv_free(v); else say(BROKEN, -1, jv_invalid_get_msg(v));
  if (!last && good) return 1;
  if (at.in_number) number_ends();
  jv_parser_free(parser);
  parser = 0;
  return good;
}

// Values, numbers, numbers with more digits than jq calculates with, numbers it writes differently,
// numbers it cannot hold, halves of letters it replaces.
static unsigned told[6];
EXPORT("facts") unsigned *tell(void) {
  unsigned now[] = { jv_array_length(jv_copy(inputs)), facts.numbers, facts.rounded, facts.rewritten, facts.lost, facts.halves };
  return memcpy(told, now, sizeof told);
}

// ---- running

enum { RAW = 1, COMPACT = 2, SLURP = 4, NONE = 8, LIST = 16 };
static jq_state *jq;
static int current, coming;      // the value the filter is at, and the one `input` gives next
static int written;              // results so far
static char out[1 << 16];

static jv next_input(jq_state *q, void *data) {
  if (coming >= jv_array_length(jv_copy(inputs))) return jv_invalid();
  return jv_array_get(jv_copy(inputs), coming++);
}
static void on_error(void *data, jv text) { say(COMPILE, -1, jq_format_error(text)); }
static void on_debug(void *data, jv v) { say(MESSAGE, current, jv_dump_string(JV_ARRAY(jv_string("DEBUG:"), v), 0)); }
static void on_stderr(void *data, jv v) { say(MESSAGE, current, jv_get_kind(v) == JV_KIND_STRING ? v : jv_dump_string(v, 0)); }

static int run_on(jv value, int flags) {
  int print = flags & COMPACT ? 0 : JV_PRINT_INDENT_FLAGS(2), what = 1;
  jq_start(jq, value, 0);
  jv v;
  while (jv_is_valid(v = jq_next(jq))) {
    what = wants();
    if (what != 1) { jv_free(v); if (what) continue; return 0; }
    if (flags & LIST) putchar(written++ ? ',' : '[');
    if ((flags & RAW) && jv_get_kind(v) == JV_KIND_STRING) { fwrite(jv_string_value(v), 1, jv_string_length_bytes(jv_copy(v)), stdout); jv_free(v); }
    else jv_dumpf(v, stdout, print);
    putchar('\n');
  }
  if (jq_halted(jq)) {
    jv_free(v);
    v = jq_get_error_message(jq);
    if (jv_get_kind(v) == JV_KIND_STRING) say(STOPPED, current, v);
    else if (jv_is_valid(v) && jv_get_kind(v) != JV_KIND_NULL) say(STOPPED, current, jv_dump_string(v, 0));
    else jv_free(v);
    return 0;
  }
  if (jv_invalid_has_msg(jv_copy(v))) {
    v = jv_invalid_get_msg(v);
    say(FAILED, current, jv_get_kind(v) == JV_KIND_STRING ? v : jv_string_concat(jv_string("(not a string): "), jv_dump_string(v, 0)));
  } else jv_free(v);
  return 1;
}

// Answers 0 when jq does not understand the filter.
EXPORT("run") int run(char *filter, int flags) {
  setvbuf(stdout, out, _IOFBF, sizeof out);
  if (jq) jq_teardown(&jq);
  jq = jq_init();
  if (!jq) abort();
  jq_set_error_cb(jq, on_error, 0);
  jq_set_input_cb(jq, next_input, 0);
  jq_set_debug_cb(jq, on_debug, 0);
  jq_set_stderr_cb(jq, on_stderr, 0);
  jq_set_attr(jq, jv_string("JQ_LIBRARY_PATH"), jv_array());
  jq_set_attr(jq, jv_string("JQ_ORIGIN"), jv_string("/"));
  jq_set_attr(jq, jv_string("PROGRAM_ORIGIN"), jv_string("/"));
  jv named = jv_object_set(jv_object(), jv_string("ARGS"), JV_OBJECT(jv_string("positional"), jv_array(), jv_string("named"), jv_object()));
  int good = jq_compile_args(jq, filter, named);
  free(filter);
  if (!good) return 0;
  int all = jv_array_length(jv_copy(inputs));
  current = -1;
  written = 0;
  coming = flags & (SLURP | NONE) ? 0 : 1;
  if (flags & NONE) run_on(jv_null(), flags);
  else if (flags & SLURP) { coming = all; run_on(jv_copy(inputs), flags); }
  // `input` may take values away, so this asks each time which one is next.
  else for (coming = 0; coming < all;) { current = coming++; if (!run_on(jv_array_get(jv_copy(inputs), current), flags)) break; }
  if (flags & LIST) fputs(written ? "]" : "[]", stdout);
  fflush(stdout);
  return 1;
}
