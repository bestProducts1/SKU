import {buildBagProducts,buildElectronicsProducts} from './electronics-model.mjs?v=20261217-bags2';
import {getOrderSummary,productIdentity,isShoe,isGiftSet,orderStockLimit,isCombo,buildComboProducts,cartProductLimit} from './catalog-model.mjs?v=20261217-bags2';
window.SkuOrderModel={bags:buildBagProducts,electronics:buildElectronicsProducts,summary:getOrderSummary,identity:productIdentity,isShoe,isGiftSet,stockLimit:orderStockLimit,isCombo,combos:buildComboProducts,cartLimit:cartProductLimit};
