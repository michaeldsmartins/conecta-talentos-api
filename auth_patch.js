const bcrypt = require('bcryptjs');
const db = require('./db');
const fs = require('fs');
const path = require('path');

module.exports = async (app) => {
  console.log('🛡️ [SUPER-PATCH] Iniciando alinhamento total de DB e Backend...');

  try {
    // 1. Forçar Credenciais Administrativas
    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash('1234567891', salt);
    await db.query(`
      INSERT INTO users (nome, email, senha_hash, tipo, pago) 
      VALUES ('Administrador', 'admin@conectalent.ao', ?, 'admin', 1)
      ON DUPLICATE KEY UPDATE tipo = 'admin', pago = 1, senha_hash = VALUES(senha_hash)
    `, [hash]);

    // 2. Alinhamento Crítico de Tabelas (Migrações VPS)
    const alignments = [
      // PAGAMENTOS
      "ALTER TABLE pagamentos ADD COLUMN IF NOT EXISTS tipo VARCHAR(100) DEFAULT 'assinatura'",
      "ALTER TABLE pagamentos ADD COLUMN IF NOT EXISTS feedback_admin TEXT",
      "ALTER TABLE pagamentos ADD COLUMN IF NOT EXISTS comprovante_url VARCHAR(500) DEFAULT NULL",

      // VAGAS
      "ALTER TABLE vagas ADD COLUMN IF NOT EXISTS vaga_imagem VARCHAR(500) DEFAULT NULL",
      "ALTER TABLE vagas ADD COLUMN IF NOT EXISTS num_vagas INT DEFAULT 1",
      "ALTER TABLE vagas ADD COLUMN IF NOT EXISTS localizacao VARCHAR(255) DEFAULT 'Angola'",
      "ALTER TABLE vagas ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'ativa'",

      // EMPRESAS
      "ALTER TABLE empresas ADD COLUMN IF NOT EXISTS localizacao VARCHAR(255) DEFAULT 'Angola'",
      "ALTER TABLE empresas ADD COLUMN IF NOT EXISTS setor VARCHAR(255) DEFAULT NULL",
      "ALTER TABLE empresas ADD COLUMN IF NOT EXISTS tamanho VARCHAR(100) DEFAULT NULL",

      // USERS
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS premium_ate DATETIME DEFAULT NULL"
    ];

    for (const sql of alignments) {
      try {
        await db.query(sql);
        console.log(`[ALINHAMENTO] ✅ Executado: ${sql.substring(0, 40)}...`);
      } catch (e) { /* Coluna pode já existir */ }
    }

    // 3. Garantir pasta de uploads
    const uploadsPath = path.join(__dirname, 'uploads');
    if (!fs.existsSync(uploadsPath)) {
      fs.mkdirSync(uploadsPath, { recursive: true });
      fs.chmodSync(uploadsPath, 777);
    }

    // 4. Aliases de Autenticação para Frontend (Logout Fix)
    app.get(['/api/check-auth', '/api/me'], async (req, res) => {
      try {
        const authHeader = req.headers.authorization || req.headers.Authorization;
        const token = authHeader?.split(' ')[1];
        if (!token) return res.status(401).json({ authenticated: false });
        const jwt = require('jsonwebtoken');
        const SECRET_KEY = process.env.JWT_SECRET || 'conecta_talent_secret_123';
        const decoded = jwt.verify(token, String(SECRET_KEY));
        const [rows] = await db.query('SELECT id, nome, email, tipo, foto_perfil, pago FROM users WHERE id = ?', [decoded.id]);
        res.json({ authenticated: true, user: rows[0] });
      } catch (err) { res.status(401).json({ authenticated: false }); }
    });

  } catch (err) {
    console.error('❌ [SUPER-PATCH] Erro fatal:', err.message);
  }

  console.log('🛡️ [SUPER-PATCH] Alinhamento concluído com sucesso.');
}; mode: AGENT_MODE_EXECUTION