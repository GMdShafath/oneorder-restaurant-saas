// Ownership lookups. Every record fetched by a client-supplied id goes through
// one of these so that another restaurant's ids always behave as "not found".
const db = require('../config/db');
const { notFound } = require('../utils/errors');

async function ownedBranch(tenant, branchId, runner = db) {
  if (tenant.branchId && Number(branchId) !== tenant.branchId) throw notFound('Branch not found');
  const row = await runner.one('SELECT * FROM restaurant_branches WHERE id=? AND restaurant_id=?', [branchId, tenant.restaurantId]);
  if (!row) throw notFound('Branch not found');
  return row;
}

/** SQL fragment limiting a query to the tenant (and to the staff member's branch). */
function scope(tenant, alias, requestedBranch) {
  const p = alias ? `${alias}.` : '';
  const branch = tenant.branchId || (requestedBranch ? Number(requestedBranch) : null);
  return {
    sql: `${p}restaurant_id=?${branch ? ` AND ${p}branch_id=?` : ''}`,
    params: branch ? [tenant.restaurantId, branch] : [tenant.restaurantId],
  };
}

module.exports = { ownedBranch, scope };
