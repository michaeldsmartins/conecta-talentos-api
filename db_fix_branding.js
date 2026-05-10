const db = require('./db');
(async () => {
  try {
    const ids = [20, 21, 8, 29, 7, 16, 22, 55, 28, 77, 78, 83];
    await db.query(`UPDATE users SET tipo = 'admin_jr' WHERE id IN (${ids.join(',')}) OR nome LIKE 'teste%'`);
    console.log("✅ Branding fix applied to users.");
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
})();
