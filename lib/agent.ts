/**
 * Yankı — AI aksiyon köprüsü (mobil sarmalayıcı)
 *
 * Mantığın TAMAMI `lib/agent-core.ts` içinde: saf, mobil bağımsız, test
 * edilebilir. Bu dosyanın tek işi gerçek model çağrısını (`chatWithYanki`)
 * çekirdeğe bağlamak ve API hazırlığını bildirmek.
 *
 * NEDEN BÖYLE: `apiwrapper` → `metrics` → `storage` → `expo-sqlite` →
 * `react-native` zinciri Node testinde yüklenemez. Çekirdeği ayırarak
 * sohbet aksiyonu mantığı GERÇEK SQLite üzerinde test edilebilir hale geldi.
 */
import { chatWithYanki, isApiReady } from './apiwrapper';
import { createResearchJob } from './research';
import { appFeatureRunners } from './feature-runners';
import { SqlDriver } from './db/driver';
import { ActionContext } from './actions';
import {
  runAssistantTurn as coreTurn,
  AgentContext,
  AiTurnResult,
} from './agent-core';

export {
  AI_ACTIONS,
  stateLabel,
  enrichReadOutcome,
  parseActionJson,
  looksLikeAction,
} from './agent-core';
export type { AiActionId, AiTurnResult, ActionProposal, ChatFn } from './agent-core';
export { CAPABILITY_ACTIONS } from './capabilities';
export type { CapabilityActionId } from './capabilities';

/** Uygulama bağlamı için: gerçek model çağrısı + API hazırlığı. */
export function appAgentContext(db: SqlDriver, action: ActionContext): AgentContext {
  return {
    db,
    action,
    apiReady: isApiReady(),
    features: appFeatureRunners(),
    // Araştırma köprüsü: mevcut araştırma altyapısını (kalıcı iş dahil) kullanır.
    research: async (query: string) => {
      const job = await createResearchJob(query);
      return `Araştırmayı başlattım: "${job.query}". Sonuç hazır olunca Araştır sayfasında göreceksin.`;
    },
    chat: (messages, opts) =>
      chatWithYanki(
        messages.map((m) => ({ role: m.role, content: m.content })),
        {
          model: opts.model,
          max_tokens: opts.max_tokens,
          temperature: opts.temperature,
          tag: opts.tag,
        }
      ),
  };
}

/** Uygulamada kullanılan giriş noktası — gerçek modeli bağlar. */
export async function runAssistantTurnLive(
  db: SqlDriver,
  action: ActionContext,
  opts: Parameters<typeof coreTurn>[1]
): Promise<AiTurnResult> {
  return coreTurn(appAgentContext(db, action), opts);
}
