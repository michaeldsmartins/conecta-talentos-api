const db = require('./db');

async function createAnunciosTable() {
  try {
    console.log('Criando tabela de anuncios globais...');
    await db.query(`
      CREATE TABLE IF NOT EXISTS anuncios_globais (
        id INT AUTO_INCREMENT PRIMARY KEY,
        admin_id INT,
        titulo VARCHAR(255) NOT NULL,
        mensagem TEXT NOT NULL,
        data_criacao DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('Tabela criada com sucesso!');
    process.exit(0);
  } catch (err) {
    console.error('Erro:', err);
    process.exit(1);
  }
}

createAnunciosTable();
