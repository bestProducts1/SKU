import {buildBagProducts,buildElectronicsProducts} from './electronics-model.mjs?v=20261214-bags';
import {getOrderSummary,productIdentity,isShoe,isGiftSet,orderStockLimit,isCombo,buildComboProducts,cartProductLimit} from './catalog-model.mjs?v=20261214-bags';
window.SkuOrderModel={bags:buildBagProducts,electronics:buildElectronicsProducts,summary:getOrderSummary,identity:productIdentity,isShoe,isGiftSet,stockLimit:orderStockLimit,isCombo,combos:buildComboProducts,cartLimit:cartProductLimit};
