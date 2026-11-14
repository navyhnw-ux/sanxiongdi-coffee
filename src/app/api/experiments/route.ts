export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import type { ExperimentVariable } from "@/domain/experiment";
import {
  createExperiment,
  listExperiments,
} from "@/services/experiment-service";

export async function GET() {
  return jsonOk(listExperiments(getDb()));
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    code?: string;
    title?: string;
    hypothesis?: string | null;
    controlRoastBatchId?: string;
    treatmentRoastBatchId?: string;
    variables?: ExperimentVariable[];
    isDemo?: boolean;
  } | null;

  if (
    !body?.code ||
    !body.title ||
    !body.controlRoastBatchId ||
    !body.treatmentRoastBatchId ||
    !body.variables?.length
  ) {
    return jsonError(
      "INVALID_INPUT",
      "code、title、对照/实验批次与 variables 必填",
    );
  }

  return jsonResult(
    createExperiment(getDb(), {
      code: body.code,
      title: body.title,
      hypothesis: body.hypothesis,
      controlRoastBatchId: body.controlRoastBatchId,
      treatmentRoastBatchId: body.treatmentRoastBatchId,
      variables: body.variables,
      isDemo: body.isDemo,
    }),
    201,
  );
}
