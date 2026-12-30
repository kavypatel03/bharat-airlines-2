import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRoles, type AuthedRequest } from '../core/rbac';
import { wrapWithDataLabel } from '../core/dataEnvelope';
import {
  chatWithAssistant,
  confirmAssistantPlan,
  getExecutiveBriefing,
  runBoardMeeting,
} from '../assistant/assistantService';

export const assistantRouter = Router();

// Simple in-memory per-user rate limit (30 requests / minute)
const buckets = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const entry = buckets.get(userId);
  if (!entry || now > entry.resetAt) {
    buckets.set(userId, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 30) return false;
  entry.count += 1;
  return true;
}

assistantRouter.post('/assistant/chat', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (req: AuthedRequest, res) => {
  if (!checkRateLimit(req.user!.userId)) {
    res.status(429).json({ error: 'Assistant rate limit exceeded. Wait a minute.' });
    return;
  }
  const schema = z.object({ message: z.string().min(1).max(1000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a non-empty message.' });
    return;
  }
  const result = await chatWithAssistant({
    message: parsed.data.message,
    actor: { userId: req.user!.userId, role: req.user!.role, fullName: req.user!.fullName },
  });
  res.json(wrapWithDataLabel(result, { dataLabel: 'REAL', source: 'assistant-service' }));
});

assistantRouter.post('/assistant/confirm', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  const schema = z.object({ planId: z.string().min(4) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid planId.' });
    return;
  }
  try {
    const result = await confirmAssistantPlan({
      planId: parsed.data.planId,
      actor: { userId: req.user!.userId, role: req.user!.role, fullName: req.user!.fullName },
    });
    res.json(wrapWithDataLabel(result, { dataLabel: 'MANUAL', source: 'assistant-service' }));
  } catch (err) {
    res.status(404).json({ error: (err as Error).message });
  }
});

assistantRouter.get('/assistant/briefing', requireAuth, requireRoles('MD', 'FINANCE', 'SAFETY'), async (_req, res) => {
  const briefing = await getExecutiveBriefing();
  res.json(wrapWithDataLabel(briefing, { dataLabel: 'REAL', source: 'assistant-briefing' }));
});

assistantRouter.post('/assistant/meeting', requireAuth, requireRoles('MD'), async (req: AuthedRequest, res) => {
  const schema = z.object({
    topic: z.string().min(3).max(300),
    attendees: z.array(z.enum(['CFO', 'COO', 'CSO', 'CHRO', 'CCO', 'BANK'])).min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide topic and at least one attendee.' });
    return;
  }
  const result = await runBoardMeeting({
    topic: parsed.data.topic,
    attendees: parsed.data.attendees,
    actor: { userId: req.user!.userId, role: req.user!.role, fullName: req.user!.fullName },
  });
  res.json(wrapWithDataLabel(result, { dataLabel: 'REAL', source: 'assistant-meeting' }));
});
