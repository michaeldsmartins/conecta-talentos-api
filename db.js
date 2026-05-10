const mysql = require('mysql2');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const dbName = process.env.DB_NAME || 'conecta_talent';
console.log(`[DB] Conectando ao banco: ${dbName} em ${process.env.DB_HOST || '127.0.0.1'}:${process.env.DB_PORT || 3306}`);

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || 'Conecta@2026',
  database: dbName,
  port: process.env.DB_PORT || 3306,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

pool.getConnection((err, connection) => {
  if (err) {
    console.error('❌ Erro ao conectar ao MySQL:', err.message);
    if (err.code === 'ECONNREFUSED') {
       console.error('DICA: Verifique se o MySQL está rodando e se os dados no .env estão corretos.');
    }
  } else {
    console.log(`✅ Banco de Dados conectado [${dbName}] com sucesso!`);
    // Verificar se a tabela candidaturas existe
    connection.query('SELECT COUNT(*) as total FROM candidaturas', (e, rows) => {
      if (e) console.error('❌ Tabela candidaturas não existe:', e.message);
      else console.log(`✅ Tabela candidaturas OK - ${rows[0].total} registros`);
    });
    
    connection.query(`
      CREATE TABLE IF NOT EXISTS anuncios_globais (
        id INT AUTO_INCREMENT PRIMARY KEY,
        admin_id INT,
        titulo VARCHAR(255) NOT NULL,
        mensagem TEXT NOT NULL,
        data_criacao DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `, (e) => {
       if(e) console.error('❌ Erro criando anuncios_globais', e);
       else console.log('✅ Tabela anuncios_globais OK');
    });
    connection.release();
  }
});

module.exports = pool.promise();