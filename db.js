// SKU conversion catalog: the current warehouse sheet is the only data source.
const PRODUCT_SHEET_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vRFWYImNbJ0ao5z0VDk_VZwhOP1pnY2UZdFuwxtYOvKaNfEX4sInJh7uk-MlRSH9kffdZ5TjzhudLao/pub?gid=1967485424&single=true&output=csv";

const SHOES_SHEET_URL = PRODUCT_SHEET_URL.replace('gid=1967485424','gid=531106001');

const COMBOS_SHEET_URL = PRODUCT_SHEET_URL.replace('gid=1967485424','gid=826113014');

const BAGS_SHEET_URL = PRODUCT_SHEET_URL.replace('gid=1967485424','gid=614120026');
const ELECTRONICS_SHEET_URL = PRODUCT_SHEET_URL.replace('gid=1967485424','gid=612031028');

const CACHE_DURATION = 5 * 60 * 1000;
const PRODUCT_CACHE_KEY = "bestProducts1SkuProductsV6_Bags";
const PRODUCT_TIME_KEY = "bestProducts1SkuProductsTimeV6_Bags";
const SKU_CART_STORAGE_KEY = "bestProducts1SharedCartV3";
const SKU_CART_RESET_KEY = "bestProducts1SharedCartResetV3";
const SKU_INQUIRY_PENDING_CLEAR_KEY = "bestProducts1:sku:inquiry-clear-pending:v1";
window.perfumeDB = [];
window.orderDB = [];

function parseSkuCart(rawCart) {
  try {
    const cart = JSON.parse(rawCart || "[]");
    return Array.isArray(cart)
      ? cart.filter((item) => item && typeof item === "object")
      : [];
  } catch (error) {
    return [];
  }
}

function resetSkuCartOnce() {
  if (localStorage.getItem(SKU_CART_RESET_KEY) === "done") return;
  localStorage.removeItem("perfumeCart");
  localStorage.removeItem("bestProducts1CatalogCartV1");
  localStorage.removeItem("bestProducts1CatalogCartV2");
  localStorage.removeItem("bestProducts1SkuCartV1");
  localStorage.removeItem("bestProducts1SkuCartV2");
  localStorage.removeItem(SKU_CART_STORAGE_KEY);
  localStorage.removeItem("perfumeDB_Data_v2");
  localStorage.removeItem("perfumeDB_Time_v2");
  localStorage.removeItem("costDB_Data");
  localStorage.removeItem("orderDB_Data_v1");
  localStorage.setItem(SKU_CART_RESET_KEY, "done");
}

function readSkuToolCart() {
  resetSkuCartOnce();
  const rawCart = localStorage.getItem(SKU_CART_STORAGE_KEY);
  const cart = parseSkuCart(rawCart);
  if (cart.length) syncSkuCartInquiry(cart, true);
  else if (rawCart && hasPendingSkuInquiryClear()) {
    try {
      const stored = JSON.parse(rawCart);
      if (Array.isArray(stored) && !stored.length) syncSkuCartInquiry([], true);
    } catch {}
  }
  return cart;
}

function hasPendingSkuInquiryClear() {
  try { return localStorage.getItem(SKU_INQUIRY_PENDING_CLEAR_KEY) === "pending"; }
  catch { return false; }
}

function clearPendingSkuInquiryClear() {
  try { localStorage.removeItem(SKU_INQUIRY_PENDING_CLEAR_KEY); }
  catch (error) { console.warn("The pending inquiry retry could not be retired:", error); }
}

function writeSkuToolCart(items) {
  resetSkuCartOnce();
  const cart = reconcileSkuCombos(Array.isArray(items) ? items : []);
  localStorage.setItem(SKU_CART_STORAGE_KEY, JSON.stringify(cart));
  try {
    if (!cart.length) localStorage.setItem(SKU_INQUIRY_PENDING_CLEAR_KEY, "pending");
    else clearPendingSkuInquiryClear();
  } catch (error) { console.warn("The pending inquiry retry could not be saved:", error); }
  syncSkuCartInquiry(cart);
  return cart;
}

function reconcileSkuCombos(cart) {
  const model=window.SkuOrderModel,catalog=window.orderDB||[];
  if(!model||!catalog.length||!cart.some(model.isCombo))return cart;
  const result=[],linked=new Set(cart.filter(model.isCombo).flatMap(p=>(catalog.find(c=>c.id===p.name)?.components||p.components||[]).map(c=>c.sku)));
  let changed=false;
  for(const item of cart){
    if(!model.isCombo(item)&&!linked.has(item.name)){result.push(item);continue;}
    const p=catalog.find(p=>p.id===item.name&&p.warehouse===item.warehouse);
    const allocated=result.filter(i=>i.name===item.name&&i.warehouse===item.warehouse).reduce((n,i)=>n+Number(i.quantity),0);
    const quantity=Math.max(0,Math.min(Number(item.quantity)||0,model.cartLimit(p,result,catalog)-allocated));
    if(quantity!==item.quantity)changed=true;
    if(quantity)result.push({...item,...model.identity(p),quantity});
  }
  if(changed)window.showSkuNotice?.('Combo quantities adjusted to the available component inventory.',{warning:true});
  return result;
}

function skuInquiryQuantitySignature(items, fromCart = false) {
  const grouped = new Map();
  for (const item of items) {
    const rawSku = fromCart ? item.name || item.sku || item.id : item.sku;
    if (typeof rawSku !== "string") return null;
    const sku = rawSku.trim().toUpperCase();
    const warehouse = String(item.warehouse || sku.split("-")[0]).trim().toUpperCase().replace(/\s+WAREHOUSE$/, "").trim();
    const rawQuantity = item.quantity;
    if (!/^[A-Z]{1,10}-[A-Z0-9][A-Z0-9_-]{0,99}$/.test(sku) || warehouse !== sku.split("-")[0] ||
        (typeof rawQuantity !== "number" && !(typeof rawQuantity === "string" && /^\d+$/.test(rawQuantity.trim())))) return null;
    const quantity = Number(rawQuantity);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) return null;
    const key = `${sku}::${warehouse}`;
    const total = (grouped.get(key) || 0) + quantity;
    if (!Number.isSafeInteger(total)) return null;
    grouped.set(key, total);
  }
  return JSON.stringify([...grouped].sort(([left], [right]) => left.localeCompare(right)));
}

function syncSkuCartInquiry(cart, onlyIfChanged = false) {
  try {
    if (!window.SkuInquirySync) throw new Error("The inquiry sync helper is unavailable.");
    if (onlyIfChanged) {
      const previous = window.SkuInquirySync.read();
      if (previous && ((!cart.length && previous.action === "clear") ||
          (cart.length && previous.action !== "clear" && skuInquiryQuantitySignature(cart, true) === skuInquiryQuantitySignature(previous.items)))) {
        clearPendingSkuInquiryClear();
        return true;
      }
    }
    window.SkuInquirySync.publish(cart, { allowClear: true });
    clearPendingSkuInquiryClear();
    if (window.skuInquirySyncFailed) window.showSkuNotice?.("");
    window.skuInquirySyncFailed = false;
    return true;
  } catch (error) {
    console.warn("SKU cart saved, but inquiry sync failed:", error);
    window.skuInquirySyncFailed = true;
    const retry = cart.length || hasPendingSkuInquiryClear() ? "Refresh SKU to retry" : "Try the cart edit again";
    window.showSkuNotice?.(`SKU cart saved, but syncing failed. ${retry}; catalog and perfume-list were not updated.`, { warning: true });
    return false;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initAllData();
});

async function initAllData() {
  resetSkuCartOnce();
  const now = Date.now();
  const cachedTime = Number(localStorage.getItem(PRODUCT_TIME_KEY));
  const cachedProducts = parseSkuCart(localStorage.getItem(PRODUCT_CACHE_KEY));

  if (cachedProducts.length && cachedTime && now - cachedTime < CACHE_DURATION) {
    setProductData(cachedProducts);
    runPageLogic();
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let feeds;
    try {
      feeds = await Promise.all([PRODUCT_SHEET_URL, SHOES_SHEET_URL, COMBOS_SHEET_URL, ELECTRONICS_SHEET_URL, BAGS_SHEET_URL].map(async (url, index) => {
        const response = await fetch(`${url}&_=${now}`, {cache:"no-store", signal:controller.signal});
        if (!response.ok) throw new Error("Could not load a product sheet.");
        const csv = await response.text();
        const headers = csv.replace(/^\uFEFF/, '').split(/\r?\n/)[0].split(',').map(v=>v.trim().toLowerCase());
        const required = index>=3 ? ['sku','brand','name','price_catalog','price_perfume_list','stock','image_url','sku2'] : index===2 ? ['sku','name','items','price_catalog','price_perfume_list','image_url'] : index===1 ? ['sku','parent_sku','size','stock','price'] : ['sku','name','stock','price'];
        if (!required.every(v=>headers.includes(v))) throw new Error("Product sheet headers are incomplete.");
        const rows = parseProductCSV(csv,index>=3).filter(p=>p.id&&p.name&&(index===4||p.warehouse));
        if(index===4)return window.SkuOrderModel.bags(rows,'perfume-list');
        if(index===3)return window.SkuOrderModel.electronics(rows,'perfume-list');
        if(index===1 && rows.some(p=>!/^([A-Z]+)-XZ-/i.test(p.id))) throw new Error("Unexpected Shoes row.");
        return index ? rows : rows.filter(p=>!/^([A-Z]+)-(?:XZ|EL|BAG)-/i.test(p.id));
      }));
    } finally { controller.abort();clearTimeout(timeout); }
    const comboProducts=window.SkuOrderModel.combos(feeds[2],feeds[0],'SKU').map(p=>({...p,img:p.img||p.components[0]?.img||''}));
    const products = [...feeds[0],...feeds[1],...comboProducts,...feeds[3],...feeds[4]];
    if (!products.length) throw new Error("The product sheets are empty.");

    setProductData(products);
    localStorage.setItem(PRODUCT_CACHE_KEY, JSON.stringify(products));
    localStorage.setItem(PRODUCT_TIME_KEY, String(now));
    runPageLogic();
  } catch (error) {
    console.error("Product data could not be refreshed:", error);
    if (cachedProducts.length) {
      setProductData(cachedProducts);
      runPageLogic();
    }
  }
}

function setProductData(products) {
  window.perfumeDB = products;
  window.orderDB = products;
}

function runPageLogic() {
  if (typeof renderPerfumes === "function") renderPerfumes();
  if (typeof renderCart === "function") renderCart();
}

function parseProductCSV(csvText,rawNumbers=false) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;
  const text = String(csvText || "").replace(/^\uFEFF/, "");

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      row.push(value.trim());
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      row.push(value.trim());
      rows.push(row);
      row = [];
      value = "";
      if (char === "\r" && text[index + 1] === "\n") index += 1;
    } else {
      value += char;
    }
  }
  if (quoted) throw new Error("Incomplete quoted product data.");
  if (value || row.length) {
    row.push(value.trim());
    rows.push(row);
  }
  if (rows.length < 2) return [];

  const headers = rows.shift().map((header) => header.trim().toLowerCase());
  const numericFields = new Set([
    "price",
    "stock",
    "hot_selling_weight",
    "new_arrival_weight",
    "coming_soon_weight",
  ]);
  return rows
    .filter((values) => values.some(Boolean))
    .map((values) => {
      const product = {};
      headers.forEach((header, index) => {
        const rawValue = values[index] || "";
        product[header] = !rawNumbers && numericFields.has(header)
          ? rawValue === "" ? "" : Number(rawValue)
          : rawValue;
      });
      product.id = String(product.sku || "").trim().toUpperCase();
      product.sku = product.id;
      product.img = product.image_url || "";
      product.gender = product.target || "";
      const warehouseMatch = product.id.match(/^([A-Z]+)-/);
      product.warehouse = warehouseMatch ? warehouseMatch[1] : "";
      return product;
    });
}

function findOrderCatalogProduct(product) {
  const sku = String(product?.id || product?.sku || "").trim().toUpperCase();
  if (!sku) return null;
  return (window.orderDB || []).find(
    (candidate) => String(candidate.sku || "").trim().toUpperCase() === sku,
  ) || null;
}

function getOrderSkuForProduct(product) {
  const orderProduct = findOrderCatalogProduct(product);
  return orderProduct ? String(orderProduct.sku || "").trim() : "";
}

window.findOrderCatalogProduct = findOrderCatalogProduct;
window.getOrderSkuForProduct = getOrderSkuForProduct;
