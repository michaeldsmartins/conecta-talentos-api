const db = require('./db');
(async () => {
  try {
    await db.query("UPDATE users SET tipo = 'admin_jr' WHERE id = 21 OR nome = 'teste000'");
    console.log('✅ User 21 (teste000) updated to admin_jr');
    process.exit(0);
  } catch (err) {
    console.error('❌ Error updating user:', err.message);
    process.exit(1);
  }
})();
