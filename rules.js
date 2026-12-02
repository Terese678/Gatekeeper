// fixed rules the LLM can never override. they can only raise the risk
export function applyRules(event, risk) {
  if (event.chargebackRate >= 1) return "high";
  if (event.amount >= 10000 && risk === "low") return "medium";
  return risk;
}