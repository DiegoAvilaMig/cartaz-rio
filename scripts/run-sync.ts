import { runFullSync } from '../src/lib/events-service';
import type { SyncMode } from '../src/types/event';

function parseModeArg(): SyncMode {
  const arg = process.argv.find((a) => a.startsWith('--mode='));
  if (!arg) return 'weekly-deep';
  const val = arg.split('=')[1];
  return val === 'daily-light' ? 'daily-light' : 'weekly-deep';
}

async function main() {
  const mode = parseModeArg();
  const label =
    mode === 'daily-light'
      ? 'checagem diária leve (espaços fixos + saúde dos próximos eventos)'
      : 'busca aprofundada semanal (todas as 18 fontes + índices oficiais)';

  console.log(`Iniciando ${label}...`);
  const { syncMeta, events } = await runFullSync({ scheduled: true, mode });

  console.log(`\nSync [${mode}] concluído em ${syncMeta.lastSyncAt}`);
  console.log(`  Próxima checagem diária (07:00 BRT): ${syncMeta.nextDailyCheckAt ?? syncMeta.nextScheduledSyncAt}`);
  console.log(`  Próxima busca profunda (quarta 07:00 BRT): ${syncMeta.nextWeeklyDeepSyncAt}`);
  console.log(
    `  Checados: ${syncMeta.totalChecked ?? 0} | Coletados: ${syncMeta.totalScraped} | Novos: ${syncMeta.newEventsCount} | Promovidos: ${syncMeta.promotedCount ?? 0} | Verificados (saúde): ${syncMeta.verifiedUpcomingCount ?? 0} | Alertas: ${syncMeta.flaggedEventsCount ?? 0} | Total no catálogo: ${events.length}\n`,
  );

  for (const src of syncMeta.sources) {
    const icon =
      src.status === 'ok'
        ? 'OK '
        : src.status === 'empty'
          ? '---'
          : src.status === 'blocked'
            ? 'BLK'
            : 'ERR';
    const detail =
      src.status === 'error' || src.status === 'blocked'
        ? `${src.errorMessage} (${src.durationMs}ms)`
        : `${src.checkedCount ?? '-'}→${src.foundCount} encontrados, +${src.addedCount} novos (${src.durationMs}ms)`;
    console.log(`  [${icon}] [${src.brand.toUpperCase().padEnd(9)}] ${src.sourceName}: ${detail}`);
  }

  const confirmed = events.filter((e) => e.certeza === 'confirmado').length;
  const probable = events.filter((e) => e.certeza === 'provavel').length;
  const assumption = events.filter((e) => e.certeza === 'suposicao').length;
  console.log(
    `\nClassificação final: ${confirmed} confirmados | ${probable} prováveis | ${assumption} suposições`,
  );
}

main().catch((err) => {
  console.error('Erro fatal no sync:', err);
  process.exit(1);
});
