import { dispatchWebhooks, evaluateAlerts } from "@/lib/alerts/evaluate";
import { getStore } from "@/lib/db";
import { dispatchAlertPushes, type PushResult } from "@/lib/push";
import { getQuotes } from "@/lib/quotes";
import type { AlertEvent } from "@/lib/types";

export async function runEvaluation(): Promise<{
  fired: AlertEvent[];
  warning?: string;
  checked: number;
  push: PushResult;
}> {
  const store = getStore();
  const alerts = await store.listEnabledAlerts();
  const symbols = [...new Set(alerts.map((alert) => alert.symbol))];
  const { quotes, warning } = symbols.length ? await getQuotes(symbols) : { quotes: [] };
  const prices = new Map(quotes.map((quote) => [quote.symbol, quote.price]));
  const fired = await evaluateAlerts(store, prices);
  const webhook = await store.getSetting("webhook_url");
  await dispatchWebhooks(store, fired, webhook);
  const push = await dispatchAlertPushes(store, fired);
  return { fired, warning, checked: symbols.length, push };
}
