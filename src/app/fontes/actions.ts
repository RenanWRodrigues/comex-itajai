'use server';

import { getCurrentUser } from '@/lib/auth/server';
import { dispatchWorkflow, type DispatchResult } from './dispatch';

/** "Rodar agora": the role is checked again here (a server action is a public endpoint). */
export async function runNow(_prev: DispatchResult | null, form: FormData): Promise<DispatchResult> {
  return dispatchWorkflow(await getCurrentUser(), String(form.get('task') ?? ''));
}
