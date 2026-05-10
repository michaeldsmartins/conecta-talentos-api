const db = require('./db');
const bcrypt = require('bcryptjs');

async function createAdmin() {
  const nome = 'Administrador';
  const email = 'admin@conecta.com';
  const senha = 'admin123';
  const tipo = 'admin';

  try {
    const salt = await bcrypt.genSalt(10);
    const senhaHash = await bcrypt.hash(senha, salt);
    
    console.log('⏳ Ajustando banco de dados para aceitar tipo "admin"...');
    await db.query("ALTER TABLE users MODIFY COLUMN tipo ENUM('talento', 'empresa', 'admin') NOT NULL");
    
    console.log('⏳ Criando conta admin...');
    const [result] = await db.query('INSERT INTO users (nome, email, senha_hash, tipo) VALUES (?, ?, ?, ?)', [nome, email, senhaHash, tipo]);
    console.log('✅ Admin criado com sucesso! ID:', result.insertId);
    process.exit(0);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      console.log('ℹ️ Admin já existe no banco de dados.');
    } else if (err.code === 'ER_NO_SUCH_TABLE') {
      console.error('❌ Erro: A tabela "users" não existe! Importe o arquivo SQL primeiro.');
    } else {
      console.error('❌ Erro ao criar admin:', err.message);
    }
    process.exit(1);
  }
}

createAdmin();
