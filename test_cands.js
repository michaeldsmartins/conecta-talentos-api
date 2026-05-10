const mysql = require('mysql2/promise');
const fs = require('fs');
const dotenv = require('dotenv');

dotenv.config({ path: './.env' });

async function run() {
  try {
    const db = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'conecta_talent',
      port: process.env.DB_PORT || 3306
    });

    // See recent candidatures
    const [cands] = await db.query('SELECT * FROM candidaturas ORDER BY id DESC LIMIT 10');
    console.log('--- RECENT CANDIDATURES ---');
    console.log(JSON.stringify(cands, null, 2));

    // Get the first talent user ID
    const [talents] = await db.query('SELECT id, nome FROM users WHERE tipo="talento" LIMIT 1');
    if (talents.length > 0) {
       console.log('--- TEST RUN FOR TALENT', talents[0].id, '---');
       const sql = `
          SELECT c.*, v.titulo, e.nome_empresa
          FROM candidaturas c
          LEFT JOIN vagas v ON c.vaga_id = v.id
          LEFT JOIN empresas e ON v.empresa_id = e.user_id
          WHERE c.talento_id = ?
       `;
       const [hist] = await db.query(sql, [talents[0].id]);
       console.log('HISTORY FETCH:', JSON.stringify(hist, null, 2));
    }

    process.exit(0);
  } catch(e) {
    console.error('FATAL:', e.message);
    process.exit(1);
  }
}
run();
