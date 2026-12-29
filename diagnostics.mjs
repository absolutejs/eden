// Static checks only. Never evaluate caller expressions or report option values.
const targets = [
  { name: "normalizeOffsetPage", from: "@absolutejs/eden" },
  { name: "withResponseDeadline", from: "@absolutejs/eden" },
  { name: "clampPageIndex", from: "@absolutejs/eden" },
  { name: "getPageCount", from: "@absolutejs/eden" },
  { name: "getPageRange", from: "@absolutejs/eden" },
];
function inspectEden(review, { absent, unknown }) {
  const { call } = review;
  const arg = (i, key) =>
    call.argumentLiteral ? call.argumentLiteral(i, key) : unknown;
  function check(value, label, predicate) {
    if (value === unknown) review.pending.add(label);
    else if (!predicate(value)) review.errors.add("Supply " + label);
  }
  function integer(value, key, min = 1) {
    check(
      value,
      key + " as an integer of at least " + min,
      (v) => typeof v === "number" && Number.isSafeInteger(v) && v >= min,
    );
  }
  function callback(index, key, optional = false) {
    const fn = key
      ? call.argumentField?.(index, key)?.callback
      : call.argumentCallback?.(index);
    if (fn === unknown) review.pending.add(key ?? "callback");
    else if (fn !== true && !(optional && fn === absent))
      review.errors.add(
        "Supply a function for " + (key ?? "argument " + (index + 1)),
      );
  }
  function eden({
    api,
    call,
    arg,
    check,
    integer,
    callbackAt,
    pending,
    prod,
    warnings,
    errors,
  }) {
    if (api === "withResponseDeadline") {
      if (arg(0) !== absent) callbackAt(0, undefined, true);
      if (arg(1, "ms") !== absent) integer(arg(1, "ms"), "a response deadline");
      if (arg(1, "methods") !== absent) {
        const items = call.argumentMembers?.(1, "methods", "list");
        if (!items) {
          if (arg(1, "methods") === unknown) pending.add("deadline methods");
          else errors.add("Supply a method list");
        }
        for (const item of items ?? []) {
          const method = item.literal("$self");
          check(
            method,
            "an HTTP method",
            (v) => typeof v === "string" && /^[A-Za-z-]+$/.test(v),
          );
          if (
            prod &&
            typeof method === "string" &&
            !["GET", "HEAD"].includes(method.toUpperCase())
          )
            warnings.add(
              "Review retries after a deadline. A server may still complete a write",
            );
        }
      }
    } else if (api === "normalizeOffsetPage") {
      if (call.invalidOptions || arg(0) === absent)
        errors.add("Supply a pagination request");
      for (const key of ["defaultLimit", "maxLimit"]) integer(arg(1, key), key);
      const max = arg(1, "maxLimit"),
        def = arg(1, "defaultLimit");
      if (typeof max === "number" && typeof def === "number" && max < def)
        warnings.add("Eden clamps defaultLimit to maxLimit");
    } else {
      const keys =
        api === "getPageCount"
          ? ["total", "pageSize"]
          : api === "clampPageIndex"
            ? ["pageIndex", "total", "pageSize"]
            : ["pageIndex", "pageSize", "rowCount", "total"];
      keys.forEach((k, i) => integer(arg(i), k, k === "pageSize" ? 1 : 0));
    }
  }
  eden({ ...review, arg, check, integer, callbackAt: callback });
}

export default {
  contract: 1,
  check(context) {
    if (!context.reviewSource)
      return [
        {
          id: "source",
          label: "eden diagnostics",
          status: "skip",
          detail: "Use Doctor 0.147.0 or later for package source checks.",
        },
      ];
    return context.reviewSource(targets, inspectEden);
  },
};
