const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

async function fix() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'Conecta@2026',
    database: process.env.DB_NAME || 'conecta_talent'
  });

  console.log('--- Iniciando Correção de Links VAZIOS ---');

  // Ajustar o IP correto
  const correctBase = 'http://187.77.229.245:3005/';
  
  const tables = [
    { table: 'users', col: 'foto_perfil' },
    { table: 'empresas', col: 'logo_url' },
    { table: 'perfis_talento', col: 'cv_url' },
    { table: 'pagamentos', col: 'comprovante_url' }
  ];

  for (const t of tables) {
    // Caso 1: Corrige links que por erro ficaram 'http:///uploads...'
    const [res1] = await connection.execute(
      `UPDATE ${t.table} SET ${t.col} = REPLACE(${t.col}, 'http:///', ?) WHERE ${t.col} LIKE 'http:///%'`,
      [correctBase]
    );
    
    // Caso 2: Corrige links que estão sem a porta :3005
    const [res2] = await connection.execute(
      `UPDATE ${t.table} SET ${t.col} = REPLACE(${t.col}, 'http://187.77.229.245/', ?) WHERE ${t.col} LIKE 'http://187.77.229.245/%' AND ${t.col} NOT LIKE '%:3005%'`,
      [correctBase]
    );

    console.log(`Tabela ${t.table}: ${res1.affectedRows + res2.affectedRows} fotos corrigidas.`);
  }

  await connection.end();
  console.log('--- Links Corrigidos! ---');
}

fix().catch(err => {
  console.error(err);
  process.exit(1);
});
