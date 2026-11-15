-- NULL keeps existing scalar rule semantics; new/edited rules store normalized groups.
ALTER TABLE inventory_rule ADD COLUMN filter_groups JSON NULL;
