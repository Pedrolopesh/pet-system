-- "Creche e hotel" vira os dois tipos: ninguém perde o hotel na virada.
UPDATE "shops" SET "business_types" = array_append("business_types", 'hotel'::"BusinessType")
 WHERE 'creche' = ANY("business_types") AND NOT ('hotel' = ANY("business_types"));

-- Quem já tem serviço de banho ou tosa cadastrado ganha o tipo.
UPDATE "shops" s SET "business_types" = array_append(s."business_types", 'banho'::"BusinessType")
 WHERE NOT ('banho' = ANY(s."business_types"))
   AND EXISTS (SELECT 1 FROM "products" p WHERE p."shop_id" = s."id" AND p."category" = 'servico' AND p."active" AND p."name" ~* '(banho|tosa)');
