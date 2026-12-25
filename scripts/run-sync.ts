import { runFullSync } from '../src/lib/events-service';

async function main() {
  console.log('🔄 Iniciando sincronização de eventos Claro & Petrobras (RJ)...');
  const { syncMeta, events } = await runFullSync({ scheduled: true });

  console.log(`\n✅ Sync concluído em ${syncMeta.lastSyncAt}`);
  console.log(`   Próxima execução agendada (07:00 BRT): ${syncMeta.nextScheduledSyncAt}`);
  console.log(`   Eventos coletados: ${syncMeta.totalScraped} | Novos: ${syncMeta.newEventsCount} | Total no catálogo: ${events.length}\n`);

  for (const src of syncMeta.sources) {
    const icon = src.status === 'ok' ? '✓' : src.status === 'empty' ? '○' : '✗';
    const detail =
      src.status === 'error'
        ? `erro: ${src.errorMessage}`
        : `${src.foundCount} encontrados, ${src.addedCount} novos (${src.durationMs}ms)`;
    console.log(`   ${icon} [${src.brand.toUpperCase()}] ${src.sourceName}: ${detail}`);
  }
}

main().catch((err) => {
  console.error('Erro fatal no sync:', err);
  process.exit(1);
});
