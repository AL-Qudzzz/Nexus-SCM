-- Opsional, dijalankan manual pada database yang sudah ada. Hanya merapikan nama tampilan;
-- data_status, is_synthetic, lineage, dan audit log tidak disentuh. Backup dulu.
BEGIN;
UPDATE factories SET factory_name = REPLACE(factory_name, ' (Demo)', '') WHERE factory_name LIKE '% (Demo)';
UPDATE vehicle_models_demo SET model_name = REPLACE(model_name, ' (Demo)', '') WHERE model_name LIKE '% (Demo)';
UPDATE dealers_demo SET dealer_name = REPLACE(dealer_name, ' (Demo)', '') WHERE dealer_name LIKE '% (Demo)';
UPDATE carriers_demo SET carrier_name = REPLACE(carrier_name, ' (Demo)', '') WHERE carrier_name LIKE '% (Demo)';
UPDATE inventory_balances SET item_name = REPLACE(item_name, ' (Demo)', '') WHERE item_name LIKE '% (Demo)';
UPDATE suppliers_demo SET supplier_name = REPLACE(supplier_name, ' (Demo)', '') WHERE supplier_name LIKE '% (Demo)';
UPDATE warehouses_demo SET warehouse_name = REPLACE(warehouse_name, ' (Demo)', '') WHERE warehouse_name LIKE '% (Demo)';
UPDATE parts_demo SET part_name = REPLACE(part_name, ' (Demo)', '') WHERE part_name LIKE '% (Demo)';
UPDATE suppliers_demo SET supplier_name = REPLACE(supplier_name, ' Demo', '') WHERE supplier_name LIKE '% Demo';
COMMIT;
