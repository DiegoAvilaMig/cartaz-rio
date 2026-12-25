import { runFullSync } from '../src/lib/events-service';

async function main() {
  console.log('Iniciando sincronização de eventos Claro & Petrobras (RJ)...');
  const { syncMeta, events } = await runFullSync({ scheduled: true });

  console.log(`\nSync concluído em ${syncMeta.lastSyncAt}`);
  console.log(`  Próxima execução agendada (07:00 BRT): ${syncMeta.nextScheduledSyncAt}`);
  console.log(
    `  Checados: ${syncMeta.totalChecked ?? 0} | Coletados: ${syncMeta.totalScraped} | Novos: ${syncMeta.newEventsCount} | Promovidos: ${syncMeta.promotedCount ?? 0} | Total no catálogo: ${events.length}\n`,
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
    if (src.subSourceNotes?.length) {
      for (const note of src.subSourceNotes) {
        console.log(`         • ${note}`);
      }
    }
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
