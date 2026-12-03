import {buildElectronicsProducts} from './electronics-model.mjs?v=20261203-unified';
import {getOrderSummary,productIdentity,isShoe,isGiftSet,orderStockLimit,isCombo,buildComboProducts,cartProductLimit} from './catalog-model.mjs?v=20261106-combos';
window.SkuOrderModel={electronics:buildElectronicsProducts,summary:getOrderSummary,identity:productIdentity,isShoe,isGiftSet,stockLimit:orderStockLimit,isCombo,combos:buildComboProducts,cartLimit:cartProductLimit};
