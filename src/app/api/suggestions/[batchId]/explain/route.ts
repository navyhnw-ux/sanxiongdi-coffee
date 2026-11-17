import { NextResponse } from "next/server";
import { withStudioDb } from "@/db/runtime";
import {
  canStartAiCall,
  defaultAiUsageBudgetFromEnv,
} from "@/domain/ai-usage-guard";
import {
  explainAnalysisReadOnly,
  toOutboundExplainDto,
} from "@/services/ai/analysis-explain";
import { generateBatchSuggestions } from "@/services/suggestion-service";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ batchId: string }> };

/**
 * 受限 AI 解释：白名单 DTO；无配置明确失败；不发明焙参。
 * 默认不启用自主研究问题；无日预算则拒绝无限调用。
 */
export async function POST(req: Request, ctx: Ctx) {
  const { batchId } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as {
    humanQuestion?: string | null;
  };

  return withStudioDb(async (db) => {
    const reportRes = generateBatchSuggestions(db, batchId, undefined, {
      persist: false,
    });
    if (!reportRes.ok) {
      return NextResponse.json(reportRes, { status: 404 });
    }
    const report = reportRes.value;
    const dto = toOutboundExplainDto({
      roastBatchId: report.roastBatchId,
      batchCode: report.batchCode,
      ruleVersion: report.ruleVersion,
      evidenceLevel: report.evidenceLevel.level,
      evidenceReasons: report.evidenceLevel.reasons,
      observations: report.recommendations.map((r) => r.observation),
      supportingEvidence: report.recommendations.flatMap((r) =>
        r.supportingEvidence.map((e) => e.summary),
      ),
      counterEvidence: report.recommendations.flatMap((r) =>
        r.counterEvidence.map((e) => e.summary),
      ),
      missingData: report.recommendations.flatMap((r) => r.missingData),
      humanQuestion: body.humanQuestion ?? null,
    });

    // 先走解释门禁（未配置 → AI_UNCONFIGURED）；外呼前再查预算
    const explained = await explainAnalysisReadOnly(dto, {
      allowAutonomousResearchQuestions: false,
    });
    if (!explained.ok) {
      return NextResponse.json(explained, { status: 400 });
    }
    if (explained.value.status === "ok") {
      const budget = defaultAiUsageBudgetFromEnv();
      const gate = canStartAiCall(
        budget,
        { callsToday: 0, inFlight: 0, inflightKeys: new Set() },
        `explain:${batchId}`,
      );
      if (!gate.allowed) {
        return NextResponse.json({
          ok: true,
          value: {
            status: "disabled",
            code: "AI_BUDGET_BLOCKED",
            message: gate.reason,
            meta: explained.value.meta,
          },
        });
      }
    }
    return NextResponse.json(explained);
  });
}
