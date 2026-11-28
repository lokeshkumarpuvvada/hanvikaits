async function writeAuditLog(client, actorId, event, details = {}) {
    await client.query(
        `INSERT INTO security_logs (actor_id, event, details)
         VALUES ($1, $2, $3::jsonb)`,
        [actorId || null, event, JSON.stringify(details)],
    );
}

async function withTransaction(pool, callback) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await callback(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

module.exports = {
    withTransaction,
    writeAuditLog,
};
