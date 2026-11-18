import { err, ok, type Result } from "./result";

/**
 * P1-2：生产退料须对照原领料单据。
 * - 累计退料 ≤ 原领料数量
 * - lot / location 须属于该领料单明细
 */
export function validateReturnAgainstIssueDocument(input: {
  issueQuantityGrams: number;
  alreadyReturnedGrams: number;
  returnGrams: number;
  issueLotId: string;
  issueLocationId: string;
  returnLotId: string;
  returnLocationId: string;
}): Result<{ remainingAfter: number }> {
  const {
    issueQuantityGrams,
    alreadyReturnedGrams,
    returnGrams,
    issueLotId,
    issueLocationId,
    returnLotId,
    returnLocationId,
  } = input;

  if (
    !Number.isInteger(issueQuantityGrams) ||
    !Number.isInteger(alreadyReturnedGrams) ||
    !Number.isInteger(returnGrams) ||
    issueQuantityGrams <= 0 ||
    alreadyReturnedGrams < 0 ||
    returnGrams <= 0
  ) {
    return err("INVALID_INPUT", "退料/领料数量须为正整数克");
  }
  if (returnLotId !== issueLotId || returnLocationId !== issueLocationId) {
    return err(
      "INVALID_INPUT",
      "退料 Lot/仓位必须与原领料单据一致",
      { issueLotId, issueLocationId, returnLotId, returnLocationId },
    );
  }
  const remaining = issueQuantityGrams - alreadyReturnedGrams;
  if (returnGrams > remaining) {
    return err("INSUFFICIENT_STOCK", "退料超过原领料单据剩余可退数量", {
      returnGrams,
      remaining,
      issueQuantityGrams,
      alreadyReturnedGrams,
    });
  }
  return ok({ remainingAfter: remaining - returnGrams });
}
