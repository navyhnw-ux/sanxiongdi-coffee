# Grokbot

Personal chat assistant built with the [Agent SDK](https://cursor.com/docs/bdk) (`@grok/agent-sdk`).

It answers in the user's language, can **remember** short facts across turns, and **recall** them later. Local playground and HTTP are available out of the box.

## Project layout

```
grokbot/
  bot/
    agent.ts          # model config (grok-4.7)
    instructions.md   # system prompt
    tools/            # remember + recall
    hooks/memory.ts   # turn journal
  evals/              # smoke eval
```

## Run locally

```bash
cd grokbot
npm install
npx @grok/agent-sdk@0.6.0 login
npx @grok/agent-sdk@0.6.0 dev
```

Open the playground URL printed by `dev` (usually `http://127.0.0.1:3000/playground`).

One-shot turn without the playground:

```bash
npx @grok/agent-sdk@0.6.0 run --dir . --message "记住：我的城市是上海"
```

## Checks

```bash
cd grokbot
npx @grok/agent-sdk@0.6.0 validate --dir .
npx tsc --noEmit
npx @grok/agent-sdk@0.6.0 eval --dir . --tag smoke
```

## Deploy

From your own machine (keeps the one-time alias token out of shared logs):

```bash
cd grokbot
npx @grok/agent-sdk@0.6.0 validate --dir .
npx @grok/agent-sdk@0.6.0 deploy --dir . --dry-run
npx @grok/agent-sdk@0.6.0 deploy --dir .
```

Manage deployed agents at https://cursor.com/dashboard/deployed-agents.
