const router = require('express').Router();
const c = require('../controllers/menuController');
const { authenticate, tenant, can, activeSubscription } = require('../middleware/auth');
const { z, validate, numericParam, text, optional, money, id, webUrl } = require('../middleware/validate');

numericParam(router, 'id', 'integrationId');
router.use(authenticate, tenant);

const branchQuery = validate(z.object({ branchId: id.optional() }), 'query');
const manage = [can('menu.manage'), activeSubscription];
const stock = [can('inventory.manage'), activeSubscription];
const category = { name: text(100), sortOrder: z.coerce.number().int().min(0).max(1000).default(0) };
const item = validate(z.object({
  categoryId: id, name: text(160), description: optional(500), price: money, imageUrl: webUrl,
  isVeg: z.boolean(), isAvailable: z.boolean().default(true),
  variants: z.array(z.object({ name: text(80), price: money })).max(20).default([]),
  customizations: z.array(z.object({ name: text(80), extraPrice: money })).max(30).default([]),
  ingredients: z.array(z.object({ inventoryId: id, quantity: z.coerce.number().positive().max(100000) })).max(40).default([])
    .refine((v) => new Set(v.map((i) => i.inventoryId)).size === v.length, 'each ingredient can be listed once'),
}));
const quantity = z.coerce.number().min(0).max(10000000);
const stockFields = { name: text(120), unit: text(20), minQuantity: quantity };

router.get('/menu', can('menu.view'), branchQuery, c.get);
router.post('/menu/categories', manage, validate(z.object({ ...category, branchId: id })), c.createCategory);
router.put('/menu/categories/:id', manage, validate(z.object(category)), c.updateCategory);
router.delete('/menu/categories/:id', manage, c.deleteCategory);
router.post('/menu/items', manage, item, c.createItem);
router.put('/menu/items/:id', manage, item, c.updateItem);
router.patch('/menu/items/:id/availability', can('menu.availability'), validate(z.object({ available: z.boolean() })), c.availability);
router.delete('/menu/items/:id', manage, c.deleteItem);
router.put('/menu/items/:id/mappings/:integrationId', manage, validate(z.object({ externalItemId: text(100) })), c.mapping);
router.post('/menu/sync/:integrationId', manage, c.sync);

router.get('/inventory', can('inventory.view'), branchQuery, c.inventory);
router.post('/inventory', stock, validate(z.object({ ...stockFields, branchId: id, quantity })), c.createStock);
router.put('/inventory/:id', stock, validate(z.object(stockFields)), c.updateStock);
router.post('/inventory/:id/adjust', stock, validate(z.object({
  change: z.coerce.number().min(-10000000).max(10000000).refine((v) => v !== 0, 'cannot be zero'),
  reason: z.enum(['purchase', 'adjustment', 'waste']), note: optional(255),
})), c.adjustStock);
router.get('/inventory/:id/history', can('inventory.view'), c.stockHistory);
router.delete('/inventory/:id', stock, c.deleteStock);

module.exports = router;
