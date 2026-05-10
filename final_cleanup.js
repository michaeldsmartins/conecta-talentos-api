const mysql = require('mysql2/promise');
const path = require('path');

async function cleanup() {
  const connection = await mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: 'Conecta@2026',
    database: 'conecta_talent'
  });

  console.log('--- EXECUTANDO LIMPEZA FINAL ---');

  // 1. Corrigir Enum de Candidaturas
  console.log('Ajustando Enum de candidaturas...');
  await connection.execute(`
    ALTER TABLE candidaturas 
    MODIFY COLUMN status ENUM('pendente', 'aprovado', 'rejeitado', 'aprovada', 'rejeitada') 
    DEFAULT 'pendente'
  `);

  // 2. Reativar vagas escondidas
  console.log('Reativando vagas...');
  const [resVagas] = await connection.execute("UPDATE vagas SET status = 'ativa' WHERE status IS NULL OR status = ''");
  console.log(`- Vagas reativadas: ${resVagas.affectedRows}`);

  // 3. Garantir data de publicação
  await connection.execute("UPDATE vagas SET data_publicacao = NOW() WHERE data_publicacao IS NULL");

  // 4. Correção adicional de URLs (caso master_fix tenha perdido algo)
  const correctBase = 'http://187.77.229.245:3005/';
  const tables = [
    { table: 'users', col: 'foto_perfil' },
    { table: 'empresas', col: 'logo_url' },
    { table: 'perfis_talento', col: 'cv_url' },
    { table: 'pagamentos', col: 'comprovante_url' }
  ];

  for (const t of tables) {
    const [res] = await connection.execute(
      `UPDATE ${t.table} SET ${t.col} = REPLACE(${t.col}, 'http:///', ?) WHERE ${t.col} LIKE 'http:///%'`,
      [correctBase]
    );
    if (res.affectedRows > 0) console.log(`- Tabela ${t.table}: ${res.affectedRows} links corrigidos.`);
  }

  await connection.end();
  console.log('--- LIMPEZA FINAL CONCLUÍDA ---');
}

cleanup().catch(console.error);
