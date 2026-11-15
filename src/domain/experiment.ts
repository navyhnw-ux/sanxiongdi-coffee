import { err, ok, type Result } from "./result";

export type ExperimentStatus = "planned" | "running" | "completed" | "cancelled";

export type ExperimentVariable = {
  name: string;
  controlValue: string;
  treatmentValue: string;
  unit?: string | null;
};

/**
 * 受控实验：同一轮只允许一个主变量变化（可带可选备注变量，但不计入“主变量”）。
 */
export function validateSinglePrimaryVariable(
  variables: ExperimentVariable[],
): Result<ExperimentVariable> {
  if (variables.length === 0) {
    return err("INVALID_INPUT", "至少声明一个实验变量");
  }
  const changed = variables.filter(
    (v) => v.controlValue.trim() !== v.treatmentValue.trim(),
  );
  if (changed.length === 0) {
    return err("INVALID_INPUT", "对照组与实验组取值相同，没有可验证变化");
  }
  if (changed.length > 1) {
    return err(
      "INVALID_INPUT",
      `受控实验一次只应改变一个主变量，当前变化了 ${changed.length} 项：${changed
        .map((v) => v.name)
        .join("、")}`,
    );
  }
  const primary = changed[0]!;
  if (!primary.name.trim()) {
    return err("INVALID_INPUT", "变量名称不能为空");
  }
  return ok(primary);
}

export function assertDistinctBatches(
  controlRoastBatchId: string,
  treatmentRoastBatchId: string,
): Result<true> {
  if (!controlRoastBatchId || !treatmentRoastBatchId) {
    return err("INVALID_INPUT", "须指定对照批次与实验批次");
  }
  if (controlRoastBatchId === treatmentRoastBatchId) {
    return err("INVALID_INPUT", "对照批次与实验批次不能相同");
  }
  return ok(true);
}
