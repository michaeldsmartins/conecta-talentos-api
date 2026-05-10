const mysql = require('mysql2/promise');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

async function fixAll() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'Conecta@2026',
    database: process.env.DB_NAME || 'conecta_talent'
  });

  console.log('--- EXECUTANDO MANUTENÇÃO CRÍTICA DO BANCO ---');

  // 1. Garantir Tabela de Vagas
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS vagas (
      id INT AUTO_INCREMENT PRIMARY KEY,
      empresa_id INT,
      titulo VARCHAR(255),
      descricao TEXT,
      salario DECIMAL(10,2),
      tipo VARCHAR(50),
      habilidades_requeridas TEXT,
      num_vagas INT DEFAULT 1,
      localizacao VARCHAR(255) DEFAULT 'Angola',
      vaga_imagem VARCHAR(500) DEFAULT NULL,
      status VARCHAR(20) DEFAULT 'ativa',
      data_publicacao DATETIME DEFAULT CURRENT_TIMESTAMP,
      data_criacao DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 2. Garantir Tabela de Pagamentos (Isso resolve o envio de comprovante)
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS pagamentos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT,
      valor DECIMAL(10,2),
      tipo VARCHAR(50),
      status VARCHAR(20) DEFAULT 'pendente',
      metodo VARCHAR(50),
      comprovante_url VARCHAR(255),
      feedback_admin TEXT,
      data_pagamento DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 3. Garantir Tabela de Configurações
  await connection.execute(`
    CREATE TABLE IF NOT EXISTS config_sistema (
      id INT AUTO_INCREMENT PRIMARY KEY,
      chave VARCHAR(50) UNIQUE,
      valor TEXT
    )
  `);

  // Seed inicial se vazio
  await connection.execute("INSERT IGNORE INTO config_sistema (chave, valor) VALUES ('iban', '000600001351034230147')");
  await connection.execute("INSERT IGNORE INTO config_sistema (chave, valor) VALUES ('preco_plano', '1000')");

  // 3. Adicionar colunas caso nao existam (Status e Data para visibilidade)
  const columns = [
    { t: 'vagas', c: 'status', d: "VARCHAR(20) DEFAULT 'ativa'" },
    { t: 'vagas', c: 'data_publicacao', d: "DATETIME DEFAULT CURRENT_TIMESTAMP" },
    { t: 'vagas', c: 'num_vagas', d: "INT DEFAULT 1" },
    { t: 'vagas', c: 'localizacao', d: "VARCHAR(255) DEFAULT 'Angola'" },
    { t: 'vagas', c: 'vaga_imagem', d: "VARCHAR(500) DEFAULT NULL" },
    { t: 'users', c: 'pago', d: "TINYINT(1) DEFAULT 0" },
    { t: 'users', c: 'premium_ate', d: "DATETIME NULL" }
  ];

  for (const col of columns) {
    try {
      await connection.execute(`ALTER TABLE ${col.t} ADD COLUMN ${col.c} ${col.d}`);
      console.log(`✅ Coluna ${col.c} adicionada em ${col.t}`);
    } catch (e) {
      console.log(`ℹ️ Coluna ${col.c} já existe.`);
    }
  }

  // 4. Limpeza de links sem IP - Atualizado para Porta 80 (Proxy) ou 3000 (Local)
  await connection.execute(`UPDATE users SET foto_perfil = REPLACE(foto_perfil, 'http:///', 'http://187.77.229.245/') WHERE foto_perfil LIKE 'http:///%'`);
  await connection.execute(`UPDATE empresas SET logo_url = REPLACE(logo_url, 'http:///', 'http://187.77.229.245/') WHERE logo_url LIKE 'http:///%'`);

  // 5. Forçar Cargo de Sub-Admin de Teste
  try {
    await connection.execute("UPDATE users SET tipo = 'admin_jr', pago = 1 WHERE email = 'adminteste@adminteste.com'");
    console.log('✅ Utilizador adminteste@adminteste.com promovido a Admin Jr');
  } catch (e) {
    console.error('❌ Erro ao promover utilizador:', e.message);
  }

  await connection.end();
  console.log('--- BANCO DE DADOS HIGIENIZADO E PRONTO ---');
}

fixAll().catch(console.error);
