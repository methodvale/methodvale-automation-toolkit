#!/usr/bin/env node
/**
 * Methodvale Business Operations Tracker & Capacity Planner CLI
 * Computes:
 * - Active WIP delivery hours vs. weekly engineering capacity ceiling
 * - Monthly maintenance hours across active clients (1-10 client scaling model)
 * - Overdue maintenance & open incident alerts
 * - Generates structured JSON & Markdown Executive Operations Digest
 */
'use strict';

export function evaluateOperations(opsState) {
  const weeklyCapacityHours = Number(opsState.weeklyCapacityHours || 20);
  const maxConcurrentBuilds = Number(opsState.maxConcurrentBuilds || 2);
  const clients = Array.isArray(opsState.clients) ? opsState.clients : [];
  const tickets = Array.isArray(opsState.tickets) ? opsState.tickets : [];
  const asOf = opsState.asOfDate || new Date().toISOString().slice(0, 10);

  const activeBuilds = clients.filter(c => c.lifecycle === 'IN_DELIVERY');
  const liveClients = clients.filter(c => c.lifecycle === 'LIVE');
  const overdueMaintenance = liveClients.filter(c => c.nextMaintenanceDate && c.nextMaintenanceDate < asOf);
  const openP1Tickets = tickets.filter(t => t.status !== 'RESOLVED' && t.severity === 'P1');

  const committedBuildHoursPerWeek = activeBuilds.reduce((sum, c) => sum + Number(c.weeklyBuildHours || 5), 0);
  const monthlyMaintenanceHours = liveClients.reduce((sum, c) => sum + Number(c.monthlyMaintenanceHours || 0.75), 0);
  const weeklyMaintenanceHours = Math.round((monthlyMaintenanceHours / 4) * 100) / 100;
  const totalWeeklyCommitted = Math.round((committedBuildHoursPerWeek + weeklyMaintenanceHours) * 100) / 100;
  const utilizationPct = weeklyCapacityHours > 0 ? Math.round((totalWeeklyCommitted / weeklyCapacityHours) * 100) : 0;

  const intakeGateOpen = activeBuilds.length < maxConcurrentBuilds && utilizationPct <= 85 && openP1Tickets.length === 0;
  const warnings = [];
  if (activeBuilds.length >= maxConcurrentBuilds) warnings.push(`WIP limit reached (${activeBuilds.length}/${maxConcurrentBuilds} active builds).`);
  if (utilizationPct > 85) warnings.push(`Weekly capacity utilization high (${utilizationPct}%).`);
  if (overdueMaintenance.length > 0) warnings.push(`${overdueMaintenance.length} live client(s) have overdue maintenance checks.`);
  if (openP1Tickets.length > 0) warnings.push(`${openP1Tickets.length} open P1 incident(s) require immediate containment.`);

  return {
    asOf,
    counts: {
      totalClients: clients.length,
      activeBuilds: activeBuilds.length,
      liveClients: liveClients.length,
      overdueMaintenance: overdueMaintenance.length,
      openP1Tickets: openP1Tickets.length
    },
    capacity: {
      weeklyCapacityHours,
      committedBuildHoursPerWeek,
      weeklyMaintenanceHours,
      totalWeeklyCommitted,
      utilizationPct,
      intakeGateOpen
    },
    warnings
  };
}

export function renderOpsDigestMarkdown(evalResult) {
  const c = evalResult.counts;
  const cap = evalResult.capacity;
  return [
    `# Methodvale Weekly Operations Digest (${evalResult.asOf})`,
    '',
    `- **Intake Gate:** ${cap.intakeGateOpen ? 'OPEN (Ready for new client kickoff)' : 'HOLD (Resolve warnings before new kickoff)'}`,
    `- **Active Deliveries:** ${c.activeBuilds} | **Live Clients:** ${c.liveClients} | **Overdue Maintenance:** ${c.overdueMaintenance} | **Open P1 Incidents:** ${c.openP1Tickets}`,
    `- **Weekly Capacity Utilization:** ${cap.totalWeeklyCommitted}h / ${cap.weeklyCapacityHours}h (${cap.utilizationPct}%) — Builds: ${cap.committedBuildHoursPerWeek}h, Maintenance: ${cap.weeklyMaintenanceHours}h`,
    '',
    '## Operational Alerts',
    ...(evalResult.warnings.length ? evalResult.warnings.map(w => `- ${w}`) : ['- None — all operational guardrails nominal.'])
  ].join('\n');
}
