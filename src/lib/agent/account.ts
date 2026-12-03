// Chat settings, the account state the UI shows (Sign in with ChatGPT or the
// student's own API key), and saved conversations. Tokens and the API key are
// not here: only the background reads them (session.ts, api-key.ts). Shared
// by the background, the app and the settings page.
import { extApi, getItem, isExtension, setItem } from '../storage';

export const USAGE_URL = 'https://chatgpt.com/settings/usage';
/** Hosts the sign-in and the Responses API need, asked for when the student connects. */
export const CHAT_ORIGINS = ['https://auth.openai.com/*', 'https://api.openai.com/*'];
/** Firefox's built-in data consent: Lectio content goes to OpenAI. */
// websiteContent is a required permission (granted at install), so only this one is requested.
export const CHAT_DATA = ['personalCommunications'];

export interface Model {
  slug: string;
  name: string;
}

export type ChatMode = 'chatgpt' | 'key';

export interface ChatAccount {
  /** Which way the assistant answers: Sign in with ChatGPT, or the student's own API key. */
  mode: ChatMode;
  connected: boolean;
  email: string;
  planEnabled: boolean;
  models: Model[];
  modelsAt: number;
  model: string;
  effort: '' | 'low' | 'medium' | 'high';
  /** Asked to sign in again (tokens expired or revoked). */
  reconnect: boolean;
  message: string;
  pending: boolean;
  // Own API key (Chat Completions). The key itself is in api-key.ts's storage.
  keyProvider: string;
  keyBaseUrl: string;
  /** A key (or a keyless local server) is saved. */
  keySaved: boolean;
  /** The key's last characters, for the settings page. */
  keyHint: string;
  keyModels: Model[];
  keyModelsAt: number;
  /** The model id; may be one the provider didn't list (typed by the student). */
  keyModel: string;
  keyMessage: string;
}

export const ACCOUNT_KEY = 'chatAccount';
export const ACCOUNT_DEFAULTS: ChatAccount = {
  mode: 'chatgpt', connected: false, email: '', planEnabled: false, models: [], modelsAt: 0, model: '', effort: '', reconnect: false, message: '', pending: false,
  keyProvider: '', keyBaseUrl: '', keySaved: false, keyHint: '', keyModels: [], keyModelsAt: 0, keyModel: '', keyMessage: '',
};

export const loadAccount = async (): Promise<ChatAccount> => ({ ...ACCOUNT_DEFAULTS, ...(await getItem<Partial<ChatAccount>>(ACCOUNT_KEY, {})) });
export async function saveAccount(patch: Partial<ChatAccount>): Promise<ChatAccount> {
  const next = { ...(await loadAccount()), ...patch };
  await setItem(ACCOUNT_KEY, next);
  return next;
}

export const EFFORTS = [
  { value: '', label: 'Standard' },
  { value: 'low', label: 'Hurtig' },
  { value: 'high', label: 'Grundig' },
] as const;

/**
 * The model the student picked, if the plan still offers it, else the plan's
 * first. With an own key, a typed model counts even if the provider didn't list it.
 */
export function modelOf(account: ChatAccount): Model | null {
  if (account.mode === 'key') {
    const typed = account.keyModel.trim();
    return account.keyModels.find((m) => m.slug === typed) || (typed ? { slug: typed, name: typed } : account.keyModels[0] || null);
  }
  return account.models.find((m) => m.slug === account.model) || account.models[0] || null;
}

/** The assistant can answer: signed in with plan access, or a key is saved. */
export const chatReady = (account: ChatAccount) => (account.mode === 'key' ? account.keySaved : account.connected && account.planEnabled);

/** Host permissions (and Firefox data consent). Must run in a click handler. */
export async function requestChatPermissions(): Promise<boolean> {
  if (!isExtension) return true;
  try {
    return await extApi.permissions.request({ origins: CHAT_ORIGINS, data_collection: CHAT_DATA });
  } catch {
    // Chrome, and Firefox without built-in data consent, don't know data_collection.
    try {
      return await extApi.permissions.request({ origins: CHAT_ORIGINS });
    } catch {
      return false;
    }
  }
}

/**
 * The provider's host (a pattern like https://openrouter.ai/*) and Firefox
 * data consent. Must be the first await in a click handler: Firefox drops the
 * user gesture after any other await.
 */
export async function requestKeyPermissions(origin: string): Promise<boolean> {
  if (!isExtension) return true;
  try {
    return await extApi.permissions.request({ origins: [origin], data_collection: CHAT_DATA });
  } catch {
    // Chrome, and Firefox without built-in data consent, don't know data_collection.
    try {
      return await extApi.permissions.request({ origins: [origin] });
    } catch {
      return false;
    }
  }
}

export async function hasChatPermissions(): Promise<boolean> {
  if (!isExtension) return true;
  try {
    return await extApi.permissions.contains({ origins: CHAT_ORIGINS, data_collection: CHAT_DATA });
  } catch {
    try {
      return await extApi.permissions.contains({ origins: CHAT_ORIGINS });
    } catch {
      return true;
    }
  }
}

// ------------------------------------------------------------ conversations
// Conversations keep what the student and the assistant wrote and which
// Lectio pages and documents were read, never their contents.

export interface ToolPart {
  type: 'tool';
  name: string;
  label: string;
  href: string | null;
  status: 'running' | 'done' | 'error';
}
export interface TextPart {
  type: 'text' | 'notice';
  text: string;
  phase?: string | null;
}
export type Part = ToolPart | TextPart;

export interface UserTurn {
  role: 'user';
  text: string;
}
export interface AssistantTurn {
  role: 'assistant';
  parts: Part[];
  stopped?: boolean;
  error?: string;
  errorInfo?: string;
  limit?: boolean;
  retry?: boolean;
}
export type Turn = UserTurn | AssistantTurn;

export interface Conversation {
  id: string;
  title: string;
  created: number;
  updated: number;
  turns: Turn[];
}

export const CONVERSATIONS_KEY = 'chatConversations';
const KEEP = 30;

export const loadConversations = () => getItem<Conversation[]>(CONVERSATIONS_KEY, []);

export async function saveConversation(conversation: Conversation) {
  const list = (await loadConversations()).filter((c) => c.id !== conversation.id);
  list.unshift(conversation);
  await setItem(CONVERSATIONS_KEY, list.slice(0, KEEP));
}

export async function deleteConversation(id: string) {
  await setItem(CONVERSATIONS_KEY, (await loadConversations()).filter((c) => c.id !== id));
}

export const deleteConversations = () => setItem<Conversation[]>(CONVERSATIONS_KEY, []);
