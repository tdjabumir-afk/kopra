// Explicitly opt in to one isolated candidate; no arbitrary host/database override.
export const legacyCustomerDatabase='kopra_test_3a4b_20261226';
export const unifiedCustomerDatabase='kopra_test_3a5b_20261226';
export const unifiedCustomerStage='3A.5C.4A.7';
export function customerTarget(candidate){
 if(candidate===undefined)return legacyCustomerDatabase;
 if(candidate===unifiedCustomerStage)return unifiedCustomerDatabase;
 throw Error('Unified target rejected');
}
