import { defineEval } from "@grok/agent-sdk/evals";

export default defineEval({
  tags: ["smoke"],
  description: "Remembers a fact, then recalls it by key.",
  async test(t) {
    await t.send(
      'Please use the remember tool to save key "city" with value "Shanghai".',
    );
    t.succeeded();
    t.calledTool("remember", {
      input: { key: "city", value: "Shanghai" },
    });

    await t.send(
      'Now use the recall tool to look up key "city" and tell me the value.',
    );
    t.succeeded();
    t.calledTool("recall", { input: { key: "city" } });
  },
});
