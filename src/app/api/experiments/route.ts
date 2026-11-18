export const runtime = "nodejs";

import { studioApi, studioApiRead } from "@/db/runtime";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import type { ExperimentVariable } from "@/domain/experiment";
import {
  createExperiment,
  listExperiments,
} from "@/services/experiment-service";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    return jsonOk(listExperiments(db, ownerId));

  });
}

export async function POST(request: Request) {
  return studioApi(async (db, ownerId) => {
    const body = (await request.json().catch(() => null)) as {
      code?: string;
      title?: string;
      hypothesis?: string | null;
      controlRoastBatchId?: string;
      treatmentRoastBatchId?: string;
      variables?: ExperimentVariable[];
      isDemo?: boolean;
      replicateBatchIds?: string[];
      confounders?: Array<{ name: string; notes?: string | null }>;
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
      createExperiment(db, {
        code: body.code,
        title: body.title,
        hypothesis: body.hypothesis,
        controlRoastBatchId: body.controlRoastBatchId,
        treatmentRoastBatchId: body.treatmentRoastBatchId,
        variables: body.variables,
        isDemo: body.isDemo,
        replicateBatchIds: body.replicateBatchIds,
        confounders: body.confounders,
      }, ownerId),
      201,
    );

  });
}
