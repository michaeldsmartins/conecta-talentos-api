const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const path = require('path');
const multer = require('multer');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const db = require('./db'); 

// Auto-migração: garantir que colunas extras existam (MySQL compatível)
(async () => {
  const migrations = [
    "ALTER TABLE empresas ADD COLUMN localizacao VARCHAR(255) DEFAULT 'Angola'",
    "ALTER TABLE empresas ADD COLUMN setor VARCHAR(255) DEFAULT NULL",
    "ALTER TABLE empresas ADD COLUMN tamanho VARCHAR(100) DEFAULT NULL",
    "ALTER TABLE vagas ADD COLUMN vaga_imagem VARCHAR(500) DEFAULT NULL",
    "ALTER TABLE vagas ADD COLUMN num_vagas INT DEFAULT 1",
    "ALTER TABLE vagas ADD COLUMN localizacao VARCHAR(255) DEFAULT 'Angola'",
    "ALTER TABLE vagas ADD COLUMN status VARCHAR(50) DEFAULT 'ativa'",
    "ALTER TABLE users ADD COLUMN premium_ate DATETIME DEFAULT NULL",
    "ALTER TABLE candidaturas ADD COLUMN contato_entrevista VARCHAR(255) DEFAULT NULL",
    "ALTER TABLE candidaturas ADD COLUMN localizacao_entrevista VARCHAR(255) DEFAULT NULL",
    "ALTER TABLE candidaturas ADD COLUMN data_entrevista DATETIME DEFAULT NULL",
    "CREATE TABLE IF NOT EXISTS curtidas (id INT AUTO_INCREMENT PRIMARY KEY, vaga_id INT, user_id INT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
    "CREATE TABLE IF NOT EXISTS comentarios (id INT AUTO_INCREMENT PRIMARY KEY, vaga_id INT, user_id INT, texto TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
    "CREATE TABLE IF NOT EXISTS config_sistema (id INT AUTO_INCREMENT PRIMARY KEY, chave VARCHAR(100) UNIQUE, valor TEXT)",
    "ALTER TABLE candidaturas MODIFY COLUMN status VARCHAR(50) DEFAULT 'pendente'",
    "CREATE TABLE IF NOT EXISTS mensagens_candidatura (id INT AUTO_INCREMENT PRIMARY KEY, candidatura_id INT, remetente_id INT, texto TEXT, lida BOOLEAN DEFAULT FALSE, data_envio TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
    "CREATE TABLE IF NOT EXISTS mensagens_admin (id INT AUTO_INCREMENT PRIMARY KEY, remetente_id INT, destinatario_id INT, texto TEXT, lida BOOLEAN DEFAULT FALSE, data_envio TIMESTAMP DEFAULT CURRENT_TIMESTAMP)",
    "ALTER TABLE users MODIFY COLUMN tipo ENUM('talento', 'empresa', 'admin', 'admin_jr') DEFAULT 'talento'",
    "ALTER TABLE pagamentos ADD COLUMN feedback_admin TEXT",
    "ALTER TABLE pagamentos MODIFY COLUMN status ENUM('pendente', 'pago', 'rejeitado') DEFAULT 'pendente'",
    "ALTER TABLE vagas ADD COLUMN likes_extra INT DEFAULT 0",
    "CREATE TABLE IF NOT EXISTS solicitacoes_likes (id INT AUTO_INCREMENT PRIMARY KEY, vaga_id INT, empresa_id INT, tipo VARCHAR(20) DEFAULT 'unitario', pacote_id VARCHAR(50) DEFAULT NULL, qtd_likes INT, valor DECIMAL(10,2), status ENUM('pendente', 'pago', 'rejeitado') DEFAULT 'pendente', comprovante_url VARCHAR(500), feedback_admin TEXT, admin_id INT DEFAULT NULL, data_criacao TIMESTAMP DEFAULT CURRENT_TIMESTAMP, data_atualizacao TIMESTAMP NULL DEFAULT NULL)",
    "ALTER TABLE solicitacoes_likes ADD COLUMN tipo VARCHAR(20) DEFAULT 'unitario'",
    "ALTER TABLE solicitacoes_likes ADD COLUMN pacote_id VARCHAR(50) DEFAULT NULL",
    "ALTER TABLE solicitacoes_likes ADD COLUMN feedback_admin TEXT",
    "ALTER TABLE solicitacoes_likes ADD COLUMN admin_id INT DEFAULT NULL",
    "ALTER TABLE solicitacoes_likes ADD COLUMN data_atualizacao TIMESTAMP NULL DEFAULT NULL",
    "ALTER TABLE solicitacoes_likes ADD COLUMN comprovante_url VARCHAR(500)",
    "CREATE INDEX idx_solic_likes_status ON solicitacoes_likes(status)",
    "CREATE INDEX idx_solic_likes_empresa ON solicitacoes_likes(empresa_id)",
    "CREATE INDEX idx_solic_likes_vaga ON solicitacoes_likes(vaga_id)"
  ];
  let ok = 0, skip = 0;
  for (const m of migrations) {
    try { 
      await db.query(m); 
      ok++;
      console.log(`[MIGRATION] ✅ ${m.substring(0, 60)}...`);
    } catch(e) { 
      skip++;
      // Error 1060 = Duplicate column (already exists) - safe to ignore
      // Error 1050 = Table already exists - safe to ignore
      // Error 1061 = Duplicate key name (index already exists) - safe to ignore
      if (e.errno !== 1060 && e.errno !== 1050 && e.errno !== 1061) {
        console.log(`[MIGRATION] ℹ️ Pulado: ${m.substring(0, 40)}... (Já existe)`);
      }
    }
  }

  // Garantir Admin Master na Inicialização
  try {
    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash('admin123', salt);
    await db.query(`
      INSERT INTO users (nome, email, senha_hash, tipo, pago) 
      VALUES ('Administrador', 'admin@conectatalent.ao', ?, 'admin', 1)
      ON DUPLICATE KEY UPDATE tipo = 'admin', pago = 1
    `, [hash]);
    console.log('👑 Admin Master (admin@conectatalent.ao) verificado.');
  } catch (err) {
    console.error('⚠️ Erro ao garantir admin:', err.message);
  }

  console.log(`🚀 Banco de Dados Pronto! (${ok} aplicadas, ${skip} ignoradas)`);
})();

const SECRET_KEY = process.env.JWT_SECRET || 'conecta_talent_secret_123';

const app = express();
const port = process.env.PORT || 3000;
const baseUrl = process.env.BASE_URL || 'http://187.77.229.245'; 
const API_URL = baseUrl; 

// Auxiliar: Garante que URLs sejam absolutas
const formatUrl = (url) => {
  if (!url) return null;
  if (url.startsWith('http')) return url;
  const path = url.startsWith('/') ? url : `/${url}`;
  return `${baseUrl}${path}`;
};

// Middlewares
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());

// Configuração do Multer para Uploads
const uploadsPath = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsPath)) {
  fs.mkdirSync(uploadsPath, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsPath);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});
const upload = multer({ storage: storage });

// Servir arquivos estáticos da pasta uploads
app.use('/uploads', express.static(uploadsPath));

// Root API Check
app.get('/api', (req, res) => {
  res.json({ message: '🚀 Proteção Garantida V4 (Fix SenhaHash): API Conecta Talent rodando com sucesso!', status: 'online' });
});

// Check-Auth Endpoint (Essential for SPAs)
app.get('/api/check-auth', async (req, res) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ authenticated: false });

  try {
    const decoded = jwt.verify(token, String(SECRET_KEY));
    const [rows] = await db.query('SELECT id, nome, email, tipo, foto_perfil, pago FROM users WHERE id = ?', [decoded.id]);
    if (rows.length === 0) return res.status(401).json({ authenticated: false });
    
    const user = rows[0];
    res.json({ 
      authenticated: true, 
      user: { ...user, foto_perfil: formatUrl(user.foto_perfil) } 
    });
  } catch (err) {
    res.status(401).json({ authenticated: false });
  }
});

// --- ROTAS DA API ---

app.get('/', (req, res) => {
  res.send('🚀 Proteção Garantida V4 (Fix SenhaHash): API Conecta Talent rodando com sucesso!');
});

// 1. Listar todas as vagas (com busca e match)
app.get('/api/vagas', async (req, res) => {
  const { user_id, search, profissao } = req.query;

  try {
    let paramUserId = user_id ? parseInt(user_id) : 0;
    let sql = `
      SELECT v.*, 
             (SELECT COUNT(*) FROM candidaturas WHERE vaga_id = v.id) AS total_candidatos,
             ((SELECT COUNT(*) FROM curtidas WHERE vaga_id = v.id) + COALESCE(v.likes_extra, 0)) AS curtidas_count,
             (SELECT COUNT(*) FROM comentarios WHERE vaga_id = v.id) AS comentarios_count,
             ${paramUserId ? `(SELECT COUNT(*) FROM curtidas WHERE vaga_id = v.id AND user_id = ${paramUserId}) AS user_curtiu,` : ''}
             CASE 
               WHEN LOWER(COALESCE(u.tipo, '')) IN ('admin', 'admin_jr') OR u.id IN (20, 21, 8, 29, 7, 16, 22) THEN 'Administra\u00e7\u00e3o' 
               ELSE COALESCE(NULLIF(e.nome_empresa, ''), NULLIF(u.nome, ''), 'Administra\u00e7\u00e3o') 
             END AS nome_empresa, 
             CASE 
               WHEN LOWER(COALESCE(u.tipo, '')) IN ('admin', 'admin_jr') OR u.id IN (20, 21, 8, 29, 7, 16, 22) THEN COALESCE((SELECT valor FROM config_sistema WHERE chave = 'admin_logo' LIMIT 1), 'https://cdn-icons-png.flaticon.com/512/1063/1063196.png') 
               ELSE COALESCE(NULLIF(e.logo_url, ''), NULLIF(u.foto_perfil, ''), 'https://cdn-icons-png.flaticon.com/512/1063/1063196.png') 
             END AS logo_url,
             CASE 
               WHEN LOWER(COALESCE(u.tipo, '')) IN ('admin', 'admin_jr') OR u.id IN (20, 21, 8, 29, 7, 16, 22) THEN 'admin_jr' 
               ELSE COALESCE(u.tipo, 'talento') 
             END as user_tipo,
             e.setor, e.tamanho as empresa_tamanho
      FROM vagas v
      LEFT JOIN empresas e ON v.empresa_id = e.user_id
      LEFT JOIN users u ON v.empresa_id = u.id
    `;
    let params = [];
    let conditions = [];

    if (user_id) {
      conditions.push('NOT EXISTS (SELECT 1 FROM candidaturas WHERE vaga_id = v.id AND talento_id = ?)');
      params.push(parseInt(user_id));
    }

    if (search) {
      conditions.push('(v.titulo LIKE ? OR v.descricao LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }
    if (profissao) {
      conditions.push('v.titulo LIKE ?');
      params.push(`%${profissao}%`);
    }

    if (conditions.length > 0) {
      sql += ' WHERE ' + conditions.join(' AND ');
    }
    sql += ' ORDER BY v.data_publicacao DESC';

    let [rows] = await db.query(sql, params);
    
    // Motor de Busca "Google-like" Fallback
    if (search && rows.length === 0) {
      rows = [
        {
          id: 'google-1',
          titulo: `${search} em Angola (Web)`,
          descricao: `Resultado sugerido via busca externa para "${search}". Várias oportunidades encontradas em portais parceiros.`,
          tipo: 'remoto',
          salario: 0,
          habilidades_requeridas: '[]',
          empresa_nome: 'Busca Externa',
          is_external: true,
          match_score: 100
        },
        {
          id: 'google-2',
          titulo: `Especialista em ${search}`,
          descricao: `Confira vagas de ${search} no LinkedIn e portais globais.`,
          tipo: 'hibrido',
          salario: 0,
          habilidades_requeridas: '[]',
          empresa_nome: 'Google Index',
          is_external: true,
          match_score: 90
        }
      ];
    }
    
    if (user_id) {
      const [userRows] = await db.query('SELECT pago, premium_ate FROM users WHERE id = ?', [user_id]);
      const user = userRows[0];
      
      // Verificar se o premium expirou (NULL = Vitalício)
      let isPremium = user.pago && (!user.premium_ate || new Date(user.premium_ate) > new Date());
      
      if (!isPremium && user.pago) {
        // Auto-limpar status premium se expirou
        await db.query('UPDATE users SET pago = 0, premium_ate = NULL WHERE id = ?', [user_id]);
      }

      const [perfilRows] = await db.query('SELECT * FROM perfis_talento WHERE user_id = ?', [user_id]);
      
      if (perfilRows.length > 0) {
        const perfil = perfilRows[0];
        const habilidadesTalentoStr = perfil.habilidades || '[]';
        
        const vagasComMatch = rows.map(vaga => {
          let matchScore = 0;
          let skillsVaga = [];
          let skillsTalento = [];

          try {
            skillsVaga = JSON.parse(vaga.habilidades_requeridas || '[]');
            skillsTalento = JSON.parse(habilidadesTalentoStr || '[]');
          } catch (e) {
            skillsVaga = (vaga.habilidades_requeridas || '').split(',').map(s => s.trim());
            skillsTalento = (habilidadesTalentoStr || '').split(',').map(s => s.trim());
          }

          if (skillsVaga.length > 0 && skillsTalento.length > 0) {
            const matches = skillsVaga.filter(skill => 
              skillsTalento.some(s => s.toLowerCase() === skill.toLowerCase())
            );
            matchScore += (matches.length / skillsVaga.length) * 70;
          }

          if (perfil.localizacao && vaga.descricao && vaga.descricao.toLowerCase().includes(perfil.localizacao.toLowerCase())) {
            matchScore += 20;
          }

          if (perfil.profissao && vaga.titulo && vaga.titulo.toLowerCase().includes(perfil.profissao.toLowerCase())) {
            matchScore += 10;
          }
          
          return { 
            ...vaga, 
            match_score: Math.round(matchScore),
            logo_url: formatUrl(vaga.logo_url),
            vaga_imagem: formatUrl(vaga.vaga_imagem)
          };
        });

        vagasComMatch.sort((a, b) => b.match_score - a.match_score);
        return res.json(vagasComMatch);
      }
    }

    res.json(rows.map(v => ({ 
      ...v, 
      match_score: 0, 
      logo_url: formatUrl(v.logo_url),
      vaga_imagem: formatUrl(v.vaga_imagem)
    })));
  } catch (err) {
    console.error('❌ Erro ao buscar vagas:', err);
    res.status(500).json({ error: 'Erro ao buscar vagas' });
  }
});

// 1.0 Listar empresas para o dashboard
app.get('/api/empresas', async (req, res) => {
  const { search } = req.query;
  try {
    let sql = 'SELECT user_id, nome_empresa, logo_url, descricao, setor, tamanho FROM empresas';
    let params = [];
    if (search) {
      sql += ' WHERE nome_empresa LIKE ? OR descricao LIKE ?';
      params.push(`%${search}%`, `%${search}%`);
    }
    const [rows] = await db.query(sql, params);
    res.json(rows.map(r => ({ ...r, logo_url: formatUrl(r.logo_url) })));
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar empresas' });
  }
});

// 1.1 Listar vagas de uma empresa específica (ou admin)
app.get('/api/vagas/empresa/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const sql = `
      SELECT v.*, 
             (SELECT COUNT(*) FROM candidaturas WHERE vaga_id = v.id) AS total_candidatos,
             (SELECT COUNT(*) FROM comentarios WHERE vaga_id = v.id) AS comentarios_count,
             ((SELECT COUNT(*) FROM curtidas WHERE vaga_id = v.id) + COALESCE(v.likes_extra, 0)) AS curtidas_count
      FROM vagas v 
      WHERE v.empresa_id = ? 
      ORDER BY v.data_publicacao DESC
    `;
    const [rows] = await db.query(sql, [id]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar vagas da empresa' });
  }
});

// Novo: Dashboard consolidado para empresas
app.get('/api/empresa/:id/dashboard', async (req, res) => {
  const { id } = req.params;
  try {
    const [vagas] = await db.query("SELECT id FROM vagas WHERE empresa_id = ?", [id]);
    const vagaIds = vagas.map(v => v.id);
    
    let totalCandidatos = 0;
    if (vagaIds.length > 0) {
      const [countResult] = await db.query("SELECT COUNT(*) as total FROM candidaturas WHERE vaga_id IN (?)", [vagaIds]);
      totalCandidatos = countResult[0].total;
    }

    res.json({
      totalVagas: vagas.length,
      totalCandidatos: totalCandidatos,
      vagasAtivas: vagas.length // Por enquanto assume-se todas ativas
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao processar dashboard' });
  }
});

// 1.1.1 Listar todas as vagas para o ADMIN
app.get('/api/admin/vagas', async (req, res) => {
  try {
    const sql = `
      SELECT v.*, e.nome_empresa, (SELECT COUNT(*) FROM candidaturas WHERE vaga_id = v.id) AS total_candidatos
      FROM vagas v
      LEFT JOIN empresas e ON v.empresa_id = e.user_id
      ORDER BY v.data_publicacao DESC
    `;
    const [rows] = await db.query(sql);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar vagas' });
  }
});

// 1.2 Registrar uma candidatura
app.post('/api/candidaturas', async (req, res) => {
  const { vaga_id, talento_id } = req.body;
  console.log(`[CANDIDATURA] POST recebido: vaga_id=${vaga_id}, talento_id=${talento_id}`);
  try {
    // 1. Verificar se o usuário pagou
    const [userRows] = await db.query('SELECT pago FROM users WHERE id = ?', [talento_id]);
    if (userRows.length === 0) return res.status(404).json({ error: 'Usuário não encontrado' });
    
    if (userRows[0].pago !== 1) {
      console.log(`[CANDIDATURA] ❌ Bloqueado: Usuário ${talento_id} não possui acesso Elite.`);
      return res.status(403).json({ error: 'Acesso Elite necessário para se candidatar. Por favor, valide o seu pagamento.' });
    }

    // 2. Verificar se já existe candidatura
    const [existente] = await db.query('SELECT id FROM candidaturas WHERE vaga_id = ? AND talento_id = ?', [vaga_id, talento_id]);
    if (existente.length > 0) {
      console.log(`[CANDIDATURA] Já existe candidatura para vaga ${vaga_id} e talento ${talento_id}`);
      return res.status(400).json({ error: 'Você já se candidatou a esta vaga!' });
    }

    const sql = 'INSERT INTO candidaturas (vaga_id, talento_id, status) VALUES (?, ?, ?)';
    const [result] = await db.query(sql, [parseInt(vaga_id), parseInt(talento_id), 'pendente']);
    console.log(`[CANDIDATURA] ✅ Inserida com ID: ${result.insertId}`);
    res.status(201).json({ 
      message: 'Candidatura enviada com sucesso!', 
      recibo: {
        id: result.insertId,
        data: new Date().toLocaleString(),
        vaga_id,
        status: 'pendente'
      }
    });
  } catch (err) {
    console.error('❌ ERRO NO BANCO (Candidatura):', err.message);
    res.status(500).json({ error: 'Erro ao processar candidatura: ' + err.message });
  }
});

// 1.2.1 Listar candidatos de uma vaga
app.get('/api/vagas/:id/candidatos', async (req, res) => {
  const { id } = req.params;
  try {
    const sql = `
      SELECT c.id AS candidatura_id, c.status, c.data_candidatura, 
             u.id AS user_id, u.nome, u.email, u.foto_perfil, pt.cv_url, pt.profissao, pt.habilidades, pt.localizacao
      FROM candidaturas c
      JOIN users u ON c.talento_id = u.id
      LEFT JOIN perfis_talento pt ON u.id = pt.user_id
      WHERE c.vaga_id = ?
    `;
    const [rows] = await db.query(sql, [id]);
    
    // Formatar URLs
    const formatted = rows.map(r => ({
      ...r,
      foto_perfil: formatUrl(r.foto_perfil),
      cv_url: formatUrl(r.cv_url)
    }));
    
    res.json(formatted);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar candidatos' });
  }
});

// 1.2.2 Atualizar status da candidatura (Aprovar/Rejeitar)
app.patch('/api/candidaturas/:id', async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  try {
    console.log(`[CANDIDATURA] Atualizando ID ${id} para status: ${status}`);
    const [result] = await db.query(
      'UPDATE candidaturas SET status = ? WHERE id = ?',
      [status, id]
    );
    
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Candidatura não encontrada' });
    }
    res.json({ message: 'Candidatura atualizada com sucesso!' });
  } catch (err) {
    console.error('❌ Erro ao atualizar candidatura:', err.message);
    res.status(500).json({ error: 'Erro ao atualizar candidatura' });
  }
});

// 1.2.4 Cancelar/Deletar uma candidatura
app.delete('/api/candidaturas/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const [result] = await db.query('DELETE FROM candidaturas WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Candidatura não encontrada' });
    }
    console.log(`[CANDIDATURA] 🗑️ Candidatura ${id} cancelada`);
    res.json({ message: 'Candidatura cancelada com sucesso!' });
  } catch (err) {
    console.error('❌ Erro ao cancelar candidatura:', err.message);
    res.status(500).json({ error: 'Erro ao cancelar candidatura' });
  }
});

// ==========================================
// MÓDULO DE MENSAGENS (Chat Candidatura)
// ==========================================

// 1.2.5 Buscar mensagens de uma candidatura
app.get('/api/candidaturas/:id/mensagens', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await db.query(
      'SELECT m.*, u.nome as nome_remetente FROM mensagens_candidatura m JOIN users u ON m.remetente_id = u.id WHERE m.candidatura_id = ? ORDER BY m.data_envio ASC',
      [id]
    );
    res.json(rows);
  } catch (err) {
    console.error(`[CHAT] Erro ao buscar mensagens (ID: ${id}):`, err.message);
    res.status(500).json({ error: 'Erro ao buscar mensagens' });
  }
});

// 1.2.6 Enviar mensagem na candidatura
app.post('/api/candidaturas/:id/mensagens', async (req, res) => {
  const { id } = req.params;
  const { remetente_id, texto } = req.body;
  try {
    console.log(`[CHAT] Tentativa de envio - Candidatura: ${id}, Remetente: ${remetente_id}`);
    
    // Verificar candidatura
    const [cand] = await db.query('SELECT status FROM candidaturas WHERE id = ?', [id]);
    if (cand.length === 0) return res.status(404).json({ error: 'Candidatura não encontrada' });
    
    // Verificar remetente
    const [user] = await db.query('SELECT tipo FROM users WHERE id = ?', [remetente_id]);
    if (user.length === 0) return res.status(404).json({ error: 'Remetente não encontrado' });
    
    if (user[0].tipo === 'talento' && cand[0].status === 'rejeitada') {
      return res.status(403).json({ error: 'Você não pode enviar mensagens para uma candidatura rejeitada.' });
    }

    await db.query(
      'INSERT INTO mensagens_candidatura (candidatura_id, remetente_id, texto) VALUES (?, ?, ?)',
      [id, remetente_id, texto]
    );
    res.json({ message: 'Mensagem enviada!' });
  } catch (err) {
    console.error('[CHAT] Erro ao enviar mensagem:', err.message);
    res.status(500).json({ error: 'Erro ao enviar mensagem' });
  }
});

// 1.2.7 Contagem de mensagens não lidas
app.get('/api/mensagens/nao-lidas/:userId', async (req, res) => {
  const { userId } = req.params;
  try {
    const [rows] = await db.query(`
      SELECT COUNT(*) as total 
      FROM mensagens_candidatura m
      JOIN candidaturas c ON m.candidatura_id = c.id
      LEFT JOIN vagas v ON c.vaga_id = v.id
      WHERE (c.talento_id = ? OR v.empresa_id = (SELECT id FROM empresas WHERE user_id = ?))
      AND m.remetente_id != ? 
      AND m.lida = FALSE
    `, [userId, userId, userId]);
    
    res.json(rows[0]);
  } catch (err) {
    console.error(`[NOTIF] Erro ao buscar unread para usuário ${userId}:`, err.message);
    res.status(500).json({ error: 'Erro ao buscar notificações' });
  }
});

// 1.2.9 Global Inbox (Lista de conversas)
app.get('/api/mensagens/inbox/:userId', async (req, res) => {
  const { userId } = req.params;
  try {
    const [user] = await db.query('SELECT tipo FROM users WHERE id = ?', [userId]);
    if (user.length === 0) return res.status(404).json({ error: 'Usuário não encontrado' });
    let sql = "";
    if (user[0].tipo === 'talento') {
      sql = `
        (SELECT 
          c.id as candidatura_id,
          v.titulo as vaga_titulo,
          e.nome_empresa as interlocutor_nome,
          e.logo_url as interlocutor_foto,
          m.texto as ultima_msg,
          m.data_envio,
          (SELECT COUNT(*) FROM mensagens_candidatura WHERE candidatura_id = c.id AND remetente_id != ? AND lida = FALSE) as nao_lidas,
          'candidatura' as tipo_chat
        FROM candidaturas c
        JOIN vagas v ON c.vaga_id = v.id
        JOIN empresas e ON v.empresa_id = e.user_id
        LEFT JOIN mensagens_candidatura m ON m.id = (
          SELECT id FROM mensagens_candidatura 
          WHERE candidatura_id = c.id 
          ORDER BY data_envio DESC LIMIT 1
        )
        WHERE c.talento_id = ?
        AND (m.id IS NOT NULL))
        
        UNION
        
        (SELECT 
           0 as candidatura_id,
           'Suporte Plataforma' as vaga_titulo,
           'Administração Conecta' as interlocutor_nome,
           NULL as interlocutor_foto,
           am.texto as ultima_msg,
           am.data_envio,
           0 as nao_lidas,
           'admin' as tipo_chat
         FROM mensagens_admin am
         WHERE (am.remetente_id = ? OR am.destinatario_id = ?)
         AND am.id = (
            SELECT id FROM mensagens_admin 
            WHERE (remetente_id = ? OR destinatario_id = ? OR remetente_id = ? OR destinatario_id = ?)
            ORDER BY data_envio DESC LIMIT 1
         ))
        ORDER BY data_envio DESC
      `;
      params = [userId, userId, userId, userId, userId, userId, userId, userId];
    } else {
      sql = `
        (SELECT 
          c.id as candidatura_id,
          v.titulo as vaga_titulo,
          u.nome as interlocutor_nome,
          u.foto_perfil as interlocutor_foto,
          m.texto as ultima_msg,
          m.data_envio,
          (SELECT COUNT(*) FROM mensagens_candidatura WHERE candidatura_id = c.id AND remetente_id != ? AND lida = FALSE) as nao_lidas,
          'candidatura' as tipo_chat
        FROM candidaturas c
        JOIN vagas v ON c.vaga_id = v.id
        JOIN users u ON c.talento_id = u.id
        LEFT JOIN mensagens_candidatura m ON m.id = (
          SELECT id FROM mensagens_candidatura 
          WHERE candidatura_id = c.id 
          ORDER BY data_envio DESC LIMIT 1
        )
        WHERE v.empresa_id = ?
        AND (m.id IS NOT NULL))

        UNION

        (SELECT 
           0 as candidatura_id,
           'Suporte Plataforma' as vaga_titulo,
           'Administração Conecta' as interlocutor_nome,
           NULL as interlocutor_foto,
           am.texto as ultima_msg,
           am.data_envio,
           0 as nao_lidas,
           'admin' as tipo_chat
         FROM mensagens_admin am
         WHERE (am.remetente_id = ? OR am.destinatario_id = ?)
         AND am.id = (
            SELECT id FROM mensagens_admin 
            WHERE (remetente_id = ? OR destinatario_id = ? OR remetente_id = ? OR destinatario_id = ?)
            ORDER BY data_envio DESC LIMIT 1
         ))
        ORDER BY data_envio DESC
      `;
      params = [userId, userId, userId, userId, userId, userId, userId, userId];
    }

    const [rows] = await db.query(sql, params);
    res.json(rows);
  } catch (err) {
    console.error(`[CHAT] Erro Inbox:`, err.message);
    res.status(500).json({ error: 'Erro ao carregar inbox' });
  }
});

// 1.2.10 Buscar candidatura única
app.get('/api/candidaturas/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await db.query('SELECT * FROM candidaturas WHERE id = ?', [id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Candidatura não encontrada' });
    res.json(rows[0]);
  } catch (err) {
    console.error(`[API] Erro ao buscar candidatura ${id}:`, err.message);
    res.status(500).json({ error: 'Erro ao buscar candidatura' });
  }
});

// 1.2.8 Marcar mensagens como lidas
app.patch('/api/candidaturas/:id/mensagens/ler', async (req, res) => {
  const { id } = req.params;
  const { userId } = req.body;
  try {
    await db.query(
      'UPDATE mensagens_candidatura SET lida = TRUE WHERE candidatura_id = ? AND remetente_id != ?',
      [id, userId]
    );
    res.json({ message: 'Mensagens lidas' });
  } catch (err) {
    console.error(`[CHAT] Erro ao marcar lidas (Candidatura: ${id}):`, err.message);
    res.status(500).json({ error: 'Erro ao marcar como lidas' });
  }
});

// 1.2.3 Listar histórico do talento
app.get('/api/talentos/:id/candidaturas', async (req, res) => {
  const { id } = req.params;
  console.log(`[HISTORY] GET candidaturas para talento ID: ${id}`);
  try {
    const sql = `
      SELECT c.*, v.titulo, v.tipo, e.nome_empresa, e.logo_url, e.localizacao as empresa_localizacao
      FROM candidaturas c
      LEFT JOIN vagas v ON c.vaga_id = v.id
      LEFT JOIN empresas e ON v.empresa_id = e.user_id
      WHERE c.talento_id = ?
      ORDER BY c.data_candidatura DESC
    `;
    const [rows] = await db.query(sql, [id]);
    console.log(`[HISTORY] Encontradas ${rows.length} candidaturas para talento ${id}`);
    res.json(rows.map(r => ({ ...r, logo_url: r.logo_url ? formatUrl(r.logo_url) : '' })));
  } catch (err) {
    console.error(`[HISTORY] ❌ Erro:`, err.message);
    res.status(500).json({ error: 'Erro ao buscar histórico' });
  }
});

// Perfil público de qualquer utilizador (talento ou empresa)
app.get('/api/perfil-publico/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const [users] = await db.query('SELECT id, nome, email, tipo, foto_perfil FROM users WHERE id = ?', [id]);
    if (users.length === 0) return res.status(404).json({ error: 'Utilizador não encontrado' });
    
    const user = users[0];
    user.foto_perfil = formatUrl(user.foto_perfil);
    
    if (user.tipo === 'talento') {
      try {
        const [perfil] = await db.query('SELECT * FROM perfis_talento WHERE user_id = ?', [id]);
        if (perfil.length > 0) {
          const p = perfil[0];
          user.profissao = p.profissao || '';
          user.habilidades = p.habilidades || '[]';
          user.experiencia = p.experiencia || '';
          user.localizacao = p.localizacao || 'Angola';
          user.cv_url = formatUrl(p.cv_url);
        }
      } catch(e) { console.log('[PERFIL] Erro ao buscar perfis_talento:', e.message); }
    } else if (user.tipo === 'empresa') {
      try {
        const [emp] = await db.query('SELECT * FROM empresas WHERE user_id = ?', [id]);
        if (emp.length > 0) {
          const e = emp[0];
          user.nome_empresa = e.nome_empresa || '';
          user.nif = e.nif || '';
          user.logo_url = formatUrl(e.logo_url);
          user.site = e.site || '';
          user.descricao = e.descricao || '';
          user.setor = e.setor || '';
          user.tamanho = e.tamanho || '';
          user.localizacao = e.localizacao || 'Angola';
        }
      } catch(e) { console.log('[PERFIL] Erro ao buscar empresas:', e.message); }
    } else if (user.tipo === 'admin' || user.tipo === 'admin_jr') {
        // For\u00e7ar Branding Administrativo
        user.nome = 'Administra\u00e7\u00e3o';
      user.nome_empresa = 'Administração';
      const [config] = await db.query('SELECT valor FROM config_sistema WHERE chave = ?', ['admin_logo']);
      user.logo_url = config.length > 0 ? config[0].valor : 'https://cdn-icons-png.flaticon.com/512/1063/1063196.png';
      user.foto_perfil = user.logo_url;
    }
    
    res.json(user);
  } catch (err) {
    console.error('❌ Erro ao buscar perfil público:', err.message);
    res.status(500).json({ error: 'Erro ao buscar perfil' });
  }
});

// 1.3 Buscar perfil do talento
app.get('/api/perfil/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await db.query('SELECT * FROM perfis_talento WHERE user_id = ?', [id]);
    if (rows.length === 0) return res.json(null);
    const p = rows[0];
    p.cv_url = formatUrl(p.cv_url);
    res.json(p);
  } catch (err) {
    console.error('Erro ao buscar perfil:', err.message);
    res.json(null);
  }
});

// 1.3.1 Atualizar perfil do talento (preserva cv_url existente)
app.post('/api/perfil', async (req, res) => {
  const { user_id, profissao, habilidades, experiencia, localizacao } = req.body;
  let habilidadesJSON = "[]";
  if (Array.isArray(habilidades)) {
    habilidadesJSON = JSON.stringify(habilidades);
  } else if (typeof habilidades === 'string') {
    const list = habilidades.split(',').map(s => s.trim()).filter(s => s !== '');
    habilidadesJSON = JSON.stringify(list);
  }

  try {
    const sql = `INSERT INTO perfis_talento (user_id, profissao, habilidades, experiencia, localizacao) 
                 VALUES (?, ?, ?, ?, ?) 
                 ON DUPLICATE KEY UPDATE 
                 profissao = VALUES(profissao), 
                 habilidades = VALUES(habilidades), 
                 experiencia = VALUES(experiencia), 
                 localizacao = VALUES(localizacao)`;
    await db.query(sql, [user_id, profissao, habilidadesJSON, experiencia, localizacao]);
    res.json({ message: 'Perfil atualizado com sucesso!' });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao salvar perfil' });
  }
});

// 1.4 Rotas de Upload
app.post('/api/upload/cv', upload.single('cv'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado' });
  const { userId } = req.body;
  const fileUrl = `${baseUrl}/uploads/${req.file.filename}`;
  try {
    // INSERT row if it doesn't exist yet, otherwise just update cv_url
    await db.query(
      `INSERT INTO perfis_talento (user_id, cv_url) VALUES (?, ?) 
       ON DUPLICATE KEY UPDATE cv_url = VALUES(cv_url)`,
      [userId, fileUrl]
    );
    console.log(`[CV] ✅ CV salvo para user ${userId}: ${fileUrl}`);
    res.json({ message: 'CV enviado com sucesso!', url: fileUrl });
  } catch (err) {
    console.error('[CV] ❌ Erro:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/upload/logo', upload.single('logo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado' });
  const { userId } = req.body;
  const fileUrl = `${baseUrl}/uploads/${req.file.filename}`;
  try {
    await db.query('UPDATE empresas SET logo_url = ? WHERE user_id = ?', [fileUrl, userId]);
    res.json({ message: 'Logo enviada com sucesso!', url: fileUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Upload media genérica (ex: capas de vagas)
app.post('/api/upload/media', upload.single('media'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado' });
  const fileUrl = `${baseUrl}/uploads/${req.file.filename}`;
  res.json({ message: 'Upload concluído!', url: fileUrl });
});

// Upload oficial do Logótipo da Administração
app.post('/api/upload/admin-logo', upload.single('logo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado' });
  const fileUrl = `${baseUrl}/uploads/${req.file.filename}`;
  try {
    await db.query('INSERT INTO config_sistema (chave, valor) VALUES (?, ?) ON DUPLICATE KEY UPDATE valor = ?', ['admin_logo', fileUrl, fileUrl]);
    res.json({ message: 'Logótipo administrativo atualizado!', url: fileUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/upload/avatar', upload.single('avatar'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado' });
  const { userId } = req.body;
  const fileUrl = `${baseUrl}/uploads/${req.file.filename}`;
  try {
    const targetId = parseInt(userId);
    if (isNaN(targetId)) throw new Error('ID de usuário inválido para upload');
    
    console.log(`[UPLOAD] Salvando avatar para usuário ${targetId}: ${fileUrl}`);
    await db.query('UPDATE users SET foto_perfil = ? WHERE id = ?', [fileUrl, targetId]);
    res.json({ message: 'Foto de perfil atualizada!', url: fileUrl });
  } catch (err) {
    console.error('❌ ERRO NO UPLOAD AVATAR:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// 1.5 Health Check / Diagnóstico
app.get('/api/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'UP', database: 'CONNECTED', version: 'v4-ultra-resilient', timestamp: new Date() });
  } catch (err) {
    res.status(500).json({ status: 'DOWN', database: 'DISCONNECTED', error: err.message });
  }
});

// 1.6 Anúncios Globais
app.get('/api/anuncios', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT * FROM anuncios_globais ORDER BY data_criacao DESC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar anúncios globais' });
  }
});

app.post('/api/admin/anuncios', async (req, res) => {
  const { admin_id, titulo, mensagem } = req.body;
  try {
    const [result] = await db.query('INSERT INTO anuncios_globais (admin_id, titulo, mensagem) VALUES (?, ?, ?)', [admin_id, titulo, mensagem]);
    res.json({ message: 'Anúncio publicado com sucesso!', id: result.insertId });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao publicar anúncio' });
  }
});

app.delete('/api/admin/anuncios/:id', async (req, res) => {
  try {
    await db.query('DELETE FROM anuncios_globais WHERE id = ?', [req.params.id]);
    res.json({ message: 'Anúncio removido com sucesso!' });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao deletar anúncio' });
  }
});

// 2. Criar uma nova vaga (Empresa ou Admin)
app.post('/api/vagas', async (req, res) => {
    const { empresa_id, titulo, descricao, salario, tipo, habilidades_requeridas, num_vagas, localizacao, vaga_imagem } = req.body;
    let habilidadesJSON = "[]";
    if (typeof habilidades_requeridas === 'string') {
      const list = habilidades_requeridas.split(',').map(s => s.trim()).filter(s => s !== '');
      habilidadesJSON = JSON.stringify(list);
    } else if (Array.isArray(habilidades_requeridas)) {
      habilidadesJSON = JSON.stringify(habilidades_requeridas);
    }

    try {
      let realEmpresaId = empresa_id;
      const [empRows] = await db.query('SELECT id FROM empresas WHERE user_id = ?', [empresa_id]);
      
      if (empRows.length === 0) {
        await db.query(`
          INSERT INTO empresas (user_id, nome_empresa, descricao, setor, tamanho) 
          VALUES (?, 'Conecta Talent Oficial', 'Vagas oficiais da plataforma.', 'Tecnologia', '1-10')
        `, [empresa_id]);
      }

      const sql = `INSERT INTO vagas (empresa_id, titulo, descricao, salario, tipo, habilidades_requeridas, num_vagas, localizacao, vaga_imagem) 
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
      const params = [realEmpresaId, titulo, descricao, salario || null, tipo || 'presencial', habilidadesJSON, num_vagas || 1, localizacao || 'Angola', vaga_imagem || null];
      await db.query(sql, params);
    res.status(201).json({ message: 'Vaga criada com sucesso!' });
  } catch (err) {
    console.error('❌ ERRO CRÍTICO AO CRIAR VAGA:', err);
    res.status(500).json({ 
      error: 'Erro ao criar vaga', 
      details: err.message,
      code: err.code,
      sqlMessage: err.sqlMessage
    });
  }
});

app.post('/api/vagas/:id/destaque', async (req, res) => {
  const { id } = req.params;
  try {
    // Simula verificação de pagamento premium
    await db.query('UPDATE vagas SET titulo = CONCAT("⭐ ", titulo) WHERE id = ?', [id]);
    res.json({ message: 'Vaga destacada com sucesso!' });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao publicar vaga' });
  }
});

// ==========================================
// MÓDULO SOCIAL (Curtidas e Comentários)
// ==========================================

// Curtir / Descurtir Vaga
app.post('/api/vagas/:id/curtir', async (req, res) => {
  const vagaId = req.params.id;
  const { userId } = req.body;
  if (!userId) return res.status(400).json({ error: 'userId obrigatório' });
  try {
    const [exist] = await db.query('SELECT id FROM curtidas WHERE vaga_id = ? AND user_id = ?', [vagaId, userId]);
    if (exist.length > 0) {
      await db.query('DELETE FROM curtidas WHERE id = ?', [exist[0].id]);
      res.json({ curtido: false });
    } else {
      await db.query('INSERT INTO curtidas (vaga_id, user_id) VALUES (?, ?)', [vagaId, userId]);
      res.json({ curtido: true });
    }
  } catch(e) {
    console.error('Erro ao curtir vaga:', e);
    res.status(500).json({ error: 'Erro interno ao processar curtida' });
  }
});

// Adicionar Comentário
app.post('/api/vagas/:id/comentarios', async (req, res) => {
  const vagaId = req.params.id;
  const { userId, texto } = req.body;
  if (!userId || !texto) return res.status(400).json({ error: 'Dados incompletos' });
  try {
    const [result] = await db.query('INSERT INTO comentarios (vaga_id, user_id, texto) VALUES (?, ?, ?)', [vagaId, userId, texto]);
    res.json({ message: 'Comentário adicionado!', id: result.insertId });
  } catch(e) {
    console.error('Erro ao comentar:', e);
    res.status(500).json({ error: 'Erro ao publicar comentário' });
  }
});

// Buscar Comentários de uma Vaga
app.get('/api/vagas/:id/comentarios', async (req, res) => {
  const vagaId = req.params.id;
  try {
    const [comentarios] = await db.query(`
      SELECT c.*, u.nome, u.tipo, u.foto_perfil,
             COALESCE(e.nome_empresa, u.nome) as display_name,
             COALESCE(e.logo_url, u.foto_perfil) as display_avatar
      FROM comentarios c
      JOIN users u ON c.user_id = u.id
      LEFT JOIN empresas e ON u.id = e.user_id
      WHERE c.vaga_id = ?
      ORDER BY c.data_criacao ASC
    `, [vagaId]);

    // O formatUrl garante HTTPS
    const comsFormatados = comentarios.map(c => ({
      ...c,
      display_avatar: formatUrl(c.display_avatar) || 'https://cdn-icons-png.flaticon.com/512/3135/3135715.png'
    }));

    res.json(comsFormatados);
  } catch(e) {
    console.error('Erro ao ler comentarios:', e);
    res.status(500).json({ error: 'Erro interno' });
  }
});

// 2.3 Excluir Vaga
app.delete('/api/vagas/:id', async (req, res) => {
  const { id } = req.params;
  try {
    // Primeiro exclui as candidaturas relacionadas para evitar erro de Foreign Key
    await db.query('DELETE FROM candidaturas WHERE vaga_id = ?', [id]);
    await db.query('DELETE FROM vagas WHERE id = ?', [id]);
    res.json({ message: 'Vaga excluída com sucesso!' });
  } catch (err) {
    console.error("Erro ao excluir vaga:", err);
    res.status(500).json({ error: 'Erro ao excluir vaga' });
  }
});

// 2.2 Atualizar perfil da empresa
app.patch('/api/empresas/:id', async (req, res) => {
  const { id } = req.params;
  const { nome_empresa, descricao, setor, tamanho } = req.body;
  let finalTamanho = tamanho;
  if (!['1-10', '11-50', '51-200', '201+'].includes(finalTamanho)) {
    finalTamanho = '1-10'; // Default seguro para evitar restrição de MySQL ENUM
  }
  try {
    await db.query(
      'UPDATE empresas SET nome_empresa = ?, descricao = ?, setor = ?, tamanho = ? WHERE user_id = ?',
      [nome_empresa, descricao, setor, finalTamanho, id]
    );
    res.json({ message: 'Perfil da empresa atualizado com sucesso!' });
  } catch (err) {
    console.error('Erro na atualização da empresa:', err);
    res.status(500).json({ error: 'Erro ao atualizar perfil da empresa' });
  }
});


// 4.1 Check payment status
app.get('/api/pagamento/status/:userId', async (req, res) => {
  const { userId } = req.params;
  try {
    // Busca o registro mais recente (SELECT * é mais seguro contra mudanças de esquema)
    const [rows] = await db.query('SELECT * FROM pagamentos WHERE user_id = ? ORDER BY id DESC LIMIT 1', [userId]);
    
    if (rows.length > 0) {
      const row = rows[0];
      // Garante que as chaves esperadas pelo frontend existam
      return res.json({
        status: row.status || 'pendente',
        feedback_admin: row.feedback_admin || "",
        comprovante_url: row.comprovante_url || "",
        data_criacao: row.data_criacao || row.created_at || new Date()
      });
    }
    
    // Se não houver registro nenhum
    res.json({ status: 'pendente', feedback_admin: "" });
  } catch (err) {
    console.error("Erro crítico no status de pagamento:", err);
    res.json({ status: 'pendente', feedback_admin: "Erro de sincronização. Contacte suporte." });
  }
});

// 5. Pagamento (Novo Fluxo Manual com Comprovante)
app.post('/api/pagamento/comprovante', upload.single('comprovante'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Nenhum comprovante enviado' });
  const { user_id } = req.body;
  const fileUrl = `${baseUrl}/uploads/${req.file.filename}`;
  
  try {
    console.log('--- NOVO COMPROVANTE ---');
    console.log('Body recebido:', req.body);
    console.log('Ficheiro:', req.file ? req.file.filename : 'NENHUM');
    
    const user_id = req.body.user_id || req.body.userId; 
    const sql = 'INSERT INTO pagamentos (user_id, valor, tipo, status, metodo, comprovante_url) VALUES (?, ?, ?, ?, ?, ?)';

    
    const targetUserId = parseInt(user_id);
    if (isNaN(targetUserId)) {
      throw new Error('ID de usuário inválido ou não fornecido');
    }

    const preco = process.env.PRECO_PLANO || 1000;
    await db.query(sql, [targetUserId, preco, 'assinatura', 'pendente', 'IBAN / Transferência', fileUrl]);
    res.json({ message: 'Comprovante enviado! O sistema será liberado em até 24h após análise.', url: fileUrl });
  } catch (err) {
    console.error('❌ ERRO NO BANCO (Pagamento):', err.message);
    res.status(500).json({ error: err.message });
  }
});


// --- ROTAS DE ADMINISTRADOR ---

// A. Listar pagamentos para aprovação
app.get('/api/admin/pagamentos', async (req, res) => {
  try {
    const sql = `
      SELECT p.*, COALESCE(u.nome, '') AS nome, COALESCE(u.email, '') AS email
      FROM pagamentos p
      LEFT JOIN users u ON p.user_id = u.id
      ORDER BY p.id DESC
    `;
    const [rows] = await db.query(sql);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar pagamentos' });
  }
});

// B. Aprovar ou Rejeitar pagamento
app.patch('/api/admin/pagamentos/:id', async (req, res) => {
  const { id } = req.params;
  const { status, feedback } = req.body; // 'pago' ou 'rejeitado'
  
  try {
    console.log(`[ADMIN] Alterando status pagamento ${id} para ${status}`);
    const [pagamentoRows] = await db.query('SELECT user_id FROM pagamentos WHERE id = ?', [id]);
    
    if (pagamentoRows.length === 0) {
      return res.status(404).json({ error: 'Pagamento não encontrado' });
    }
    
    const userId = pagamentoRows[0].user_id;

    // Identificar o tipo do usuário para decidir a expiração
    const [userRows] = await db.query('SELECT tipo FROM users WHERE id = ?', [userId]);
    const tipoUsuario = userRows[0]?.tipo || 'talento';

    await db.query('UPDATE pagamentos SET status = ?, feedback_admin = ? WHERE id = ?', [status, feedback || null, id]);
    
    if (status === 'pago') {
      if (tipoUsuario === 'empresa') {
        // Empresas: Acesso Vitalício
        await db.query('UPDATE users SET pago = ?, premium_ate = NULL WHERE id = ?', [true, userId]);
      } else {
        // Candidatos (Talentos): Acesso por 24 horas cada vez que pagar conforme pedido ("pagar todas as vezes")
        const dataExpiracao = new Date();
        dataExpiracao.setHours(dataExpiracao.getHours() + 24);
        await db.query('UPDATE users SET pago = ?, premium_ate = ? WHERE id = ?', [true, dataExpiracao, userId]);
      }
    } else {
      await db.query('UPDATE users SET pago = ?, premium_ate = NULL WHERE id = ?', [false, userId]);
    }
    
    res.json({ message: `Pagamento atualizado para ${status}` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao atualizar pagamento', details: err.message });
  }
});

// C. Excluir Pagamento
app.delete('/api/admin/pagamentos/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await db.query('DELETE FROM pagamentos WHERE id = ?', [id]);
    res.json({ message: 'Pagamento excluído com sucesso!' });
  } catch (err) {
    console.error('[ADMIN] Erro ao excluir pagamento:', err.message);
    res.status(500).json({ error: 'Erro ao excluir pagamento' });
  }
});

// D. Gerenciar Usuários (Listar e Excluir)
app.get('/api/admin/users', async (req, res) => {
  try {
    const [rows] = await db.query('SELECT id, nome, email, tipo, pago, foto_perfil, data_criacao FROM users ORDER BY id DESC');
    res.json(rows.map(r => ({ ...r, foto_perfil: formatUrl(r.foto_perfil) })));
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar usuários' });
  }
});

app.get('/api/admin/comunidade', async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT u.id, u.nome, u.email, u.tipo, u.pago, u.foto_perfil, u.data_criacao,
             pt.profissao, pt.localizacao, pt.habilidades
      FROM users u
      LEFT JOIN perfis_talento pt ON u.id = pt.user_id
      WHERE u.tipo = 'talento'
      ORDER BY u.id DESC
    `);
    res.json(rows.map(r => ({ ...r, foto_perfil: formatUrl(r.foto_perfil) })));
  } catch (err) {
    console.error('[ADMIN] Erro ao buscar comunidade:', err.message);
    res.status(500).json({ error: 'Erro ao buscar comunidade' });
  }
});

app.get('/api/admin/candidatos-pendentes', async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT id, nome, email, tipo, data_criacao 
      FROM users 
      WHERE (pago = FALSE OR pago IS NULL)
      AND tipo != 'admin'
      ORDER BY id DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar candidatos pendentes' });
  }
});

app.post('/api/admin/aprovar-direto/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await db.query('UPDATE users SET pago = TRUE WHERE id = ?', [id]);
    res.json({ message: 'Candidato ativado com sucesso!' });
  } catch (err) {
    console.error('[ADMIN] Erro ao aprovar direto:', err.message);
    res.status(500).json({ error: 'Erro ao aprovar direto' });
  }
});

app.delete('/api/admin/users/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await db.query('DELETE FROM users WHERE id = ?', [id]);
    res.json({ message: 'Usuário excluído com sucesso!' });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao excluir usuário' });
  }
});

// E. Gestão de Administradores Junior (Admin Jr)
app.get('/api/admin/admins', async (req, res) => {
  try {
    const [rows] = await db.query("SELECT id, nome, email, tipo, data_criacao FROM users WHERE tipo = 'admin_jr' ORDER BY id DESC");
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar administradores' });
  }
});

app.post('/api/admin/admins', async (req, res) => {
  const { nome, email, senha } = req.body;
  if (!nome || !email || !senha) return res.status(400).json({ error: 'Dados incompletos' });
  try {
    const hashedPassword = await bcrypt.hash(senha, 10);
    await db.query(
      'INSERT INTO users (nome, email, senha_hash, tipo, pago) VALUES (?, ?, ?, ?, ?)',
      [nome, email, hashedPassword, 'admin_jr', 1]
    );
    res.status(201).json({ message: 'Administrador Junior criado com sucesso!' });
  } catch (err) {
    if (err.errno === 1062) return res.status(400).json({ error: 'Email já registado' });
    res.status(500).json({ error: 'Erro ao criar administrador' });
  }
});

app.delete('/api/admin/admins/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await db.query("DELETE FROM users WHERE id = ? AND tipo = 'admin_jr'", [id]);
    res.json({ message: 'Acesso revogado com sucesso!' });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao remover administrador' });
  }
});

// 1. Listar um usuário específico (Status Premium p/ polling)
app.get('/api/users/:id/status', async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await db.query('SELECT id, pago, premium_ate FROM users WHERE id = ?', [id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Usuário não encontrado' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar status do usuário' });
  }
});

// G. Chat Administrativo (Admin <=> Empresa/User)
app.get('/api/admin/mensagens/:userId', async (req, res) => {
  const { userId } = req.params; // ID da empresa/user
  const { adminId } = req.query; // ID do admin
  try {
    const [rows] = await db.query(
      `SELECT * FROM mensagens_admin 
       WHERE (remetente_id = ? AND destinatario_id = ?) 
          OR (remetente_id = ? AND destinatario_id = ?)
       ORDER BY data_envio ASC`,
      [adminId, userId, userId, adminId]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar chat admin' });
  }
});

app.post('/api/admin/mensagens', async (req, res) => {
  const { remetente_id, destinatario_id, texto } = req.body;
  try {
    await db.query(
      'INSERT INTO mensagens_admin (remetente_id, destinatario_id, texto) VALUES (?, ?, ?)',
      [remetente_id, destinatario_id, texto]
    );
    res.json({ message: 'Mensagem enviada' });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao enviar mensagem admin' });
  }
});

// F. Manutenção e Integridade (Admin Only / Interno)
app.post('/api/admin/fix-integrity', async (req, res) => {
  try {
    console.log("🚀 Iniciando correção de integridade de dados via API...");
    // Update vagas that use empresas.id instead of users.id
    const sql = `
      UPDATE vagas v 
      JOIN empresas e ON v.empresa_id = e.id 
      SET v.empresa_id = e.user_id 
      WHERE v.empresa_id NOT IN (SELECT id FROM users WHERE tipo IN ('empresa', 'admin'));
    `;
    const [result] = await db.query(sql);
    console.log(`✅ Sucesso! Vagas afetadas: ${result.affectedRows}`);
    res.json({ message: 'Integridade restaurada!', affectedRows: result.affectedRows });
  } catch (err) {
    console.error("❌ Erro na correção:", err.message);
    res.status(500).json({ error: 'Erro ao processar correção' });
  }
});

// E. Configurações Globais do Sistema
const CONFIG_SECURITY_PASSWORD = '1234567891';

/** Valor da BD tem prioridade sobre .env (evita PRECO_PLANO no servidor “pisar” o que a admin gravou). */
const pickConfigValue = (fromDb, envName, fallback) => {
  if (fromDb !== undefined && fromDb !== null) {
    const s = String(fromDb).trim();
    if (s !== '') return s;
  }
  if (envName) {
    const envVal = process.env[envName];
    if (envVal !== undefined && envVal !== null && String(envVal).trim() !== '') {
      return String(envVal).trim();
    }
  }
  return fallback;
};

app.get('/api/config', async (req, res) => {
  const config = {};
  try {
    const [rows] = await db.query('SELECT chave, valor FROM config_sistema');
    rows.forEach((r) => {
      const k = String(r.chave || '').trim();
      if (!k) return;
      let v = r.valor;
      if (v != null && Buffer.isBuffer(v)) v = v.toString('utf8');
      config[k] = v;
    });
  } catch (err) {
    console.log('ℹ️ Tabela config_sistema não encontrada ou erro na query, usando padrões.');
  }

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');

  /* Unifica chaves antigas / maiúsculas com as que o front e o POST usam */
  const firstNonEmpty = (...vals) => {
    for (const x of vals) {
      if (x === undefined || x === null) continue;
      const s = String(x).trim();
      if (s !== '') return s;
    }
    return undefined;
  };
  config.iban = firstNonEmpty(config.iban, config.IBAN);
  config.titular_iban = firstNonEmpty(config.titular_iban, config.TITULAR_IBAN);
  config.preco_plano = firstNonEmpty(config.preco_plano, config.PRECO_PLANO);
  delete config.IBAN;
  delete config.TITULAR_IBAN;
  delete config.PRECO_PLANO;

  config.iban = pickConfigValue(config.iban, 'IBAN', '0006 0000 1351 0342 3014 7');
  config.titular_iban = pickConfigValue(config.titular_iban, 'TITULAR_IBAN', 'VANUSA');
  config.admin_logo = pickConfigValue(config.admin_logo, 'ADMIN_LOGO', 'https://cdn-icons-png.flaticon.com/512/1063/1063196.png');
  config.preco_plano = pickConfigValue(config.preco_plano, 'PRECO_PLANO', '1000');
  
  // Novos campos de texto da área de pagamento
  config.pay_badge = config.pay_badge || 'PRÉ-QUALIFICAÇÃO ELITE';
  config.pay_title = config.pay_title || 'Investimento Estratégico em Carreira';
  config.pay_hero_title = config.pay_hero_title || 'Faça o pagamento de';
  config.pay_hero_subtitle = config.pay_hero_subtitle || 'para enviar sua candidatura';
  config.pay_bg_image = config.pay_bg_image || '';
  config.pay_notice = config.pay_notice || 'Após a confirmação do seu pagamento, o acesso completo à plataforma será libertado automaticamente — incluindo vagas exclusivas, perfil verificado e todas as funcionalidades premium.';
  config.pay_instructions = config.pay_instructions || 'VÁLIDO EM PDF OU IMAGEM DE ALTA DEFINIÇÃO';
  config.pay_button = config.pay_button || 'REIVINDICAR ACESSO ELITE';
  
  config.pay_feature1_title = config.pay_feature1_title || 'Acesso Prioritário';
  config.pay_feature1_desc = config.pay_feature1_desc || 'Visualize vagas exclusivas 24h antes da rede pública.';
  config.pay_feature2_title = config.pay_feature2_title || 'Perfil Verificado';
  config.pay_feature2_desc = config.pay_feature2_desc || 'Selo de autoridade máxima para recrutadores de RH.';
  config.pay_feature3_title = config.pay_feature3_title || 'IA de Carreira';
  config.pay_feature3_desc = config.pay_feature3_desc || 'Utilize nossa IA para otimizar currículos e cartas.';
  config.pay_bank_title = config.pay_bank_title || 'CANAL DE LIQUIDAÇÃO';
  // Rótulo do método: "IBAN" (padrão) ou "Express" (configurável na Admin)
  config.pay_bank_method_label = config.pay_bank_method_label || 'IBAN';
  config.pay_whatsapp_title = config.pay_whatsapp_title || 'VALIDAÇÃO VIA WHATSAPP';
  config.pay_whatsapp_desc = config.pay_whatsapp_desc || 'Pague pela conta e envie o talão direto no nosso canal oficial.';
  config.pay_sidebar_title = config.pay_sidebar_title || 'PORQUE O CONECTA?';
  config.pay_sidebar_desc = config.pay_sidebar_desc || 'Somos a rede de talentos de maior prestígio em Angola. Este investimento garante a manutenção da infraestrutura de IA e a triagem rigorosa dos perfis.';

  // Likes pagos (defaults)
  config.like_preco_unitario = config.like_preco_unitario || '0';
  config.like_pacotes_json = config.like_pacotes_json || '[]';
  
  res.json(config);
});

app.post('/api/config', async (req, res) => {
  const security_password = req.body.security_password;
  
  if (security_password !== CONFIG_SECURITY_PASSWORD) {
    return res.status(403).json({ error: 'Senha de segurança inválida. Alteração negada.' });
  }

  try {
    const b = req.body;
    const configs = { 
      iban: b.iban, 
      preco_plano: b.preco_plano, 
      titular_iban: b.titular_iban,
      admin_logo: b.admin_logo,
      like_preco_unitario: b.like_preco_unitario,
      like_pacotes_json: b.like_pacotes_json,
      pay_badge: b.pay_badge,
      pay_title: b.pay_title,
      pay_hero_title: b.pay_hero_title,
      pay_hero_subtitle: b.pay_hero_subtitle,
      pay_bg_image: b.pay_bg_image,
      pay_notice: b.pay_notice,
      pay_instructions: b.pay_instructions,
      pay_button: b.pay_button,
      pay_feature1_title: b.pay_feature1_title,
      pay_feature1_desc: b.pay_feature1_desc,
      pay_feature2_title: b.pay_feature2_title,
      pay_feature2_desc: b.pay_feature2_desc,
      pay_feature3_title: b.pay_feature3_title,
      pay_feature3_desc: b.pay_feature3_desc,
      pay_bank_title: b.pay_bank_title,
      pay_bank_method_label: b.pay_bank_method_label,
      pay_whatsapp_title: b.pay_whatsapp_title,
      pay_whatsapp_desc: b.pay_whatsapp_desc,
      pay_sidebar_title: b.pay_sidebar_title,
      pay_sidebar_desc: b.pay_sidebar_desc
    };
    for (const [chave, valor] of Object.entries(configs)) {
      if (valor === undefined || valor === null) continue;
      await db.query('INSERT INTO config_sistema (chave, valor) VALUES (?, ?) ON DUPLICATE KEY UPDATE valor = ?', [chave, String(valor), String(valor)]);
    }
    res.status(200).json({ message: 'Configurações atualizadas com sucesso!' });
  } catch (err) {
    console.error("❌ ERRO AO SALVAR CONFIGS:", err);
    res.status(500).json({ error: 'Erro ao salvar configurações no banco.', details: err.message });
  }
});

// ==========================================
// LIKES PAGOS (Empresa → comprovante → aprovação admin)
// ==========================================

const readConfigValue = async (chave, fallback = null) => {
  try {
    const [rows] = await db.query('SELECT valor FROM config_sistema WHERE chave = ? LIMIT 1', [chave]);
    if (rows && rows.length > 0) return rows[0].valor;
  } catch (e) {}
  return fallback;
};

const getLikePricingConfig = async () => {
  const unitRaw = await readConfigValue('like_preco_unitario', '0');
  const pacotesRaw = await readConfigValue('like_pacotes_json', '[]');
  let like_preco_unitario = Number(unitRaw);
  if (!Number.isFinite(like_preco_unitario) || like_preco_unitario < 0) like_preco_unitario = 0;
  let pacotes = [];
  try {
    const parsed = JSON.parse(pacotesRaw || '[]');
    if (Array.isArray(parsed)) pacotes = parsed;
  } catch (e) {}
  return { like_preco_unitario, pacotes };
};

// Empresa: criar pedido
app.post('/api/likes/pedidos', async (req, res) => {
  try {
    const { empresa_id, vaga_id, tipo, pacote_id, quantidade } = req.body || {};
    const empresaId = Number(empresa_id);
    const vagaId = Number(vaga_id);
    if (!empresaId || !vagaId) return res.status(400).json({ error: 'empresa_id e vaga_id são obrigatórios' });

    const [vagaRows] = await db.query('SELECT id, empresa_id FROM vagas WHERE id = ? LIMIT 1', [vagaId]);
    if (!vagaRows.length) return res.status(404).json({ error: 'Vaga não encontrada' });
    if (Number(vagaRows[0].empresa_id) !== empresaId) return res.status(403).json({ error: 'Vaga não pertence a esta empresa' });

    const pricing = await getLikePricingConfig();
    const finalTipo = (tipo === 'pacote') ? 'pacote' : 'unitario';

    let quantidadeLikes = 0;
    let valorTotal = 0;
    let finalPacoteId = null;

    if (finalTipo === 'pacote') {
      finalPacoteId = String(pacote_id || '').trim();
      if (!finalPacoteId) return res.status(400).json({ error: 'pacote_id é obrigatório para tipo=pacote' });
      const pack = pricing.pacotes.find(p => String(p.id) === finalPacoteId);
      if (!pack) return res.status(400).json({ error: 'Pacote inválido' });
      quantidadeLikes = Number(pack.qtd);
      valorTotal = Number(pack.preco);
    } else {
      quantidadeLikes = Number(quantidade);
      if (!Number.isFinite(quantidadeLikes) || quantidadeLikes <= 0) return res.status(400).json({ error: 'quantidade inválida' });
      valorTotal = quantidadeLikes * pricing.like_preco_unitario;
    }

    if (!Number.isFinite(valorTotal) || valorTotal < 0) valorTotal = 0;

    const sql = `
      INSERT INTO solicitacoes_likes (vaga_id, empresa_id, tipo, pacote_id, qtd_likes, valor, status)
      VALUES (?, ?, ?, ?, ?, ?, 'pendente')
    `;
    const [result] = await db.query(sql, [vagaId, empresaId, finalTipo, finalPacoteId, quantidadeLikes, valorTotal]);
    res.status(201).json({ id: result.insertId, status: 'pendente', quantidade_likes: quantidadeLikes, valor_total: valorTotal });
  } catch (err) {
    console.error('[LIKES] Erro ao criar pedido:', err);
    res.status(500).json({ error: 'Erro ao criar pedido', details: err.message });
  }
});

// Empresa: upload comprovante
app.post('/api/likes/pedidos/:id/comprovante', upload.single('comprovante'), async (req, res) => {
  try {
    const pedidoId = Number(req.params.id);
    const empresaId = Number(req.body.empresa_id || req.body.empresaId);
    if (!pedidoId || !empresaId) return res.status(400).json({ error: 'id e empresa_id são obrigatórios' });
    if (!req.file) return res.status(400).json({ error: 'Nenhum comprovante enviado' });

    const [rows] = await db.query('SELECT id, empresa_id, status FROM solicitacoes_likes WHERE id = ? LIMIT 1', [pedidoId]);
    if (!rows.length) return res.status(404).json({ error: 'Pedido não encontrado' });
    if (Number(rows[0].empresa_id) !== empresaId) return res.status(403).json({ error: 'Pedido não pertence a esta empresa' });
    if (rows[0].status !== 'pendente') return res.status(400).json({ error: 'Pedido não está pendente' });

    const fileUrl = `${baseUrl}/uploads/${req.file.filename}`;
    await db.query('UPDATE solicitacoes_likes SET comprovante_url = ?, data_atualizacao = NOW() WHERE id = ?', [fileUrl, pedidoId]);
    res.json({ message: 'Comprovante enviado!', comprovante_url: fileUrl });
  } catch (err) {
    console.error('[LIKES] Erro upload comprovante:', err);
    res.status(500).json({ error: 'Erro ao enviar comprovante', details: err.message });
  }
});

// Empresa: listar pedidos
app.get('/api/likes/pedidos', async (req, res) => {
  try {
    const empresaId = Number(req.query.empresa_id || req.query.empresaId);
    if (!empresaId) return res.status(400).json({ error: 'empresa_id é obrigatório' });
    const [rows] = await db.query(
      `SELECT sl.*, v.titulo as vaga_titulo
       FROM solicitacoes_likes sl
       LEFT JOIN vagas v ON sl.vaga_id = v.id
       WHERE sl.empresa_id = ?
       ORDER BY sl.id DESC`,
      [empresaId]
    );
    res.json(rows.map(r => ({ ...r, comprovante_url: formatUrl(r.comprovante_url) })));
  } catch (err) {
    res.status(500).json({ error: 'Erro ao listar pedidos', details: err.message });
  }
});

// Admin: listar pedidos (filtro status)
app.get('/api/admin/likes/pedidos', async (req, res) => {
  try {
    const { status } = req.query;
    const where = [];
    const params = [];
    if (status && ['pendente', 'pago', 'rejeitado'].includes(String(status))) {
      where.push('sl.status = ?');
      params.push(String(status));
    }
    const sql = `
      SELECT sl.*, 
             v.titulo as vaga_titulo,
             u.nome as empresa_nome,
             u.email as empresa_email
      FROM solicitacoes_likes sl
      LEFT JOIN vagas v ON sl.vaga_id = v.id
      LEFT JOIN users u ON sl.empresa_id = u.id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY sl.id DESC
    `;
    const [rows] = await db.query(sql, params);
    res.json(rows.map(r => ({ ...r, comprovante_url: formatUrl(r.comprovante_url) })));
  } catch (err) {
    res.status(500).json({ error: 'Erro ao listar pedidos', details: err.message });
  }
});

// Admin: aprovar/rejeitar (e creditar likes)
app.patch('/api/admin/likes/pedidos/:id', async (req, res) => {
  try {
    const pedidoId = Number(req.params.id);
    const { status, feedback, admin_id } = req.body || {};
    const adminId = admin_id ? Number(admin_id) : null;
    if (!pedidoId) return res.status(400).json({ error: 'id inválido' });
    if (!status) return res.status(400).json({ error: 'status é obrigatório' });

    const desired = String(status);
    if (!['aprovado', 'rejeitado', 'pago', 'pendente'].includes(desired)) {
      return res.status(400).json({ error: 'status inválido' });
    }

    const mappedStatus = desired === 'aprovado' ? 'pago' : desired;
    const [rows] = await db.query('SELECT * FROM solicitacoes_likes WHERE id = ? LIMIT 1', [pedidoId]);
    if (!rows.length) return res.status(404).json({ error: 'Pedido não encontrado' });
    const pedido = rows[0];

    await db.query(
      'UPDATE solicitacoes_likes SET status = ?, feedback_admin = ?, admin_id = ?, data_atualizacao = NOW() WHERE id = ?',
      [mappedStatus, feedback || null, adminId, pedidoId]
    );

    if (mappedStatus === 'pago') {
      await db.query('UPDATE vagas SET likes_extra = COALESCE(likes_extra, 0) + ? WHERE id = ?', [Number(pedido.qtd_likes) || 0, pedido.vaga_id]);
    }

    res.json({ message: 'Pedido atualizado', status: mappedStatus });
  } catch (err) {
    console.error('[ADMIN][LIKES] Erro ao atualizar pedido:', err);
    res.status(500).json({ error: 'Erro ao atualizar pedido', details: err.message });
  }
});

// ==========================================
// AUTENTICAÇÃO (Login e Registo)
// ==========================================

// Função Unificada de Registo
const processarRegisto = async (req, res) => {
  const { nome, email, senha, tipo } = req.body;
  if (!nome || !email || !senha) return res.status(400).json({ error: 'Dados incompletos' });

  try {
    console.log(`[AUTH] 📝 Registo: ${email} (${tipo})`);
    
    const [existing] = await db.query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) return res.status(400).json({ error: 'Email já registado' });

    const hashedPassword = await bcrypt.hash(senha, 10);
    const userType = tipo || 'talento';
    
    const [result] = await db.query(
      'INSERT INTO users (nome, email, senha_hash, tipo, pago) VALUES (?, ?, ?, ?, ?)',
      [nome, email, hashedPassword, userType, 0]
    );

    const userId = result.insertId;
    if (userType === 'empresa') {
      const nif = req.body.nif || '';
      await db.query('INSERT INTO empresas (user_id, nome_empresa, nif) VALUES (?, ?, ?)', [userId, nome, nif]);
    }

    const token = jwt.sign({ id: userId, tipo: userType }, String(SECRET_KEY), { expiresIn: '7d' });
    console.log(`[AUTH] ✅ Cadastro concluído: ID ${userId}`);
    
    res.status(201).json({ 
      token, 
      user: { id: userId, nome, email, tipo: userType, pago: 0, foto_perfil: null } 
    });
  } catch (err) {
    console.error(`[AUTH ERROR] ❌ Erro registo: ${err.message}`);
    res.status(500).json({ error: 'Erro interno ao criar conta: ' + err.message });
  }
};

app.post('/api/cadastro', processarRegisto);
app.post('/api/register', processarRegisto);

// Login
app.post('/api/login', async (req, res) => {
  try {
    const { email, senha } = req.body;
    if (!email || !senha) return res.status(400).json({ error: 'Email e senha são necessários.' });

    console.log(`[AUTH-TRACE] 1. Recebido email: ${email}`);
    
    const [users] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
    if (!users || users.length === 0) {
      console.log(`[AUTH-TRACE] 2. Usuário não encontrado: ${email}`);
      return res.status(401).json({ error: 'Credenciais inválidas.' });
    }
    
    const user = users[0];
    console.log(`[AUTH-TRACE] 3. Usuário encontrado. Tipo: ${user.tipo}. Hash presente: ${!!user.senha_hash}`);
    
    if (!user.senha_hash) {
      return res.status(500).json({ error: 'Erro de integridade', details: 'Hash da senha ausente no banco (senha_hash).' });
    }

    let senhaCorreta = false;
    try {
      senhaCorreta = await bcrypt.compare(senha, user.senha_hash);
      console.log(`[AUTH-TRACE] 4. Bcrypt comparado. Resultado: ${senhaCorreta}`);
    } catch (bcryptErr) {
      console.error('[AUTH-TRACE] 4. ERRO NO BCRYPT:', bcryptErr.message);
      return res.status(500).json({ error: 'Erro no motor de criptografia', details: bcryptErr.message });
    }

    if (!senhaCorreta) {
      return res.status(401).json({ error: 'Credenciais inválidas.' });
    }
    
    let isPago = !!user.pago;
    const token = jwt.sign(
      { id: Number(user.id), tipo: String(user.tipo) }, 
      String(SECRET_KEY), 
      { expiresIn: '7d' }
    );
    console.log('[AUTH-TRACE] 5. Token gerado com sucesso.');
    
    let extraData = {};
    if (user.tipo === 'empresa') {
      const [emp] = await db.query('SELECT * FROM empresas WHERE user_id = ?', [user.id]);
      if (emp.length > 0) {
        extraData.nome_empresa = emp[0].nome_empresa;
        extraData.logo_url = formatUrl(emp[0].logo_url);
        extraData.nif = emp[0].nif;
      }
    }
    
    res.json({
      token,
      user: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        tipo: user.tipo,
        pago: isPago,
        foto_perfil: formatUrl(user.foto_perfil),
        ...extraData
      }
    });
  } catch (err) {
    console.error('❌ LOGIN FATAL:', err);
    res.status(500).json({ 
      error: 'Erro fatal no login', 
      details: err.message 
    });
  }
});

// JSON Fallback for any other /api routes
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Endpoint de API não encontrado', path: req.originalUrl });
});

app.listen(port, () => {
  console.log(`✅ Servidor rodando em http://localhost:${port}`);
});