import express from 'express';
import axios from 'axios';

const router = express.Router();

const ERP_BASE_URL = 'http://8.140.249.32:35879/jshERP-boot';
const ERP_USERNAME = 'erptest001';
const ERP_PASSWORD = '123456';

let cachedToken: string | null = null;

type ErpRow = Record<string, any>;

function clearCachedToken() {
  cachedToken = null;
}

function isLoginOutError(error: any) {
  const message = [
    error?.response?.data?.data?.message,
    error?.response?.data?.message,
    typeof error?.response?.data === 'string' ? error.response.data : '',
    (() => {
      try {
        return JSON.stringify(error?.response?.data || '');
      } catch {
        return '';
      }
    })(),
    error?.message,
  ]
    .filter(Boolean)
    .join(' ');

  return message.includes('loginOut');
}

async function findMaterialByBarcode(token: string, barcode: string) {
  if (!barcode) {
    return null;
  }

  const response = await axios.get(`${ERP_BASE_URL}/material/list`, {
    params: {
      barCode: barcode,
      pageSize: 1,
      currentPage: 1,
    },
    headers: {
      'x-access-token': token,
      'Content-Type': 'application/json',
    },
  });

  const rows = response.data?.data?.rows || response.data?.data?.list || [];
  if (!Array.isArray(rows)) {
    return null;
  }

  return (
    rows.find((item) => String(item?.mBarCode || item?.barCode || '').trim() === barcode) ||
    rows.find((item) => String(item?.barCode || '').trim() === barcode) ||
    null
  );
}

async function enrichDepotRows(token: string, rows: ErpRow[]) {
  const enrichedRows: ErpRow[] = [];

  for (const row of rows) {
    const nextRow = { ...row };
    const hasMaterialId = nextRow.materialId !== undefined && nextRow.materialId !== null && nextRow.materialId !== '';
    if (!hasMaterialId) {
      const barcode = String(nextRow.barCode || nextRow.mBarCode || '').trim();
      if (barcode) {
        try {
          const material = await findMaterialByBarcode(token, barcode);
          if (material) {
            nextRow.materialId = material.id;
            nextRow.materialExtendId = material.meId || material.materialExtendId || '';
            nextRow.name = nextRow.name || material.name || '';
            nextRow.unit = nextRow.unit || material.unit || '';
            nextRow.materialUnit = nextRow.materialUnit || nextRow.unit || material.unit || '';
            if (nextRow.stock === undefined) {
              nextRow.stock = material.stock ?? 0;
            }
          }
        } catch (lookupError) {
          if (isLoginOutError(lookupError)) {
            throw lookupError;
          }
          console.warn('[ERP Proxy] Material lookup skipped:', lookupError instanceof Error ? lookupError.message : lookupError);
        }
      }
    }

    if (nextRow.basicNumber === undefined && nextRow.operNumber !== undefined) {
      nextRow.basicNumber = nextRow.operNumber;
    }

    enrichedRows.push(nextRow);
  }

  return enrichedRows;
}

async function findDepotHeadIdByBarcode(
  token: string,
  barcode: string,
  depotId: string,
  type: string,
  subType: string,
) {
  const search = {
    type,
    subType,
    state: '',
    number: '',
    beginTime: '',
    endTime: '',
    materialParam: barcode,
    depotIds: depotId,
  };

  const response = await axios.get(`${ERP_BASE_URL}/depotHead/list`, {
    params: {
      currentPage: 1,
      pageSize: 5,
      search: JSON.stringify(search),
    },
    headers: {
      'x-access-token': token,
      'Content-Type': 'application/json',
    },
  });

  return response.data?.data?.rows?.[0]?.id || null;
}

async function auditDepotHead(token: string, id: string | number) {
  const response = await axios.post(
    `${ERP_BASE_URL}/depotHead/batchSetStatus`,
    {
      status: '1',
      ids: String(id),
    },
    {
      headers: {
        'x-access-token': token,
        'Content-Type': 'application/json',
      },
    }
  );

  return response.data;
}

async function loginToERP(forceRefresh = false): Promise<string> {
  if (cachedToken && !forceRefresh) {
    return cachedToken;
  }

  console.log('[ERP Proxy] Logging in...');
  const response = await axios.post(
    `${ERP_BASE_URL}/user/loginNocode`,
    {
      loginName: ERP_USERNAME,
      password: ERP_PASSWORD,
    },
    {
      headers: { 'Content-Type': 'application/json' },
    }
  );

  if (response.data.code === 200 && response.data.data?.token) {
    cachedToken = response.data.data.token;
    console.log('[ERP Proxy] Login successful, token:', cachedToken);
    return cachedToken!;
  }

  throw new Error('ERP登录失败: ' + JSON.stringify(response.data));
}

async function withErpToken<T>(action: (token: string) => Promise<T>): Promise<T> {
  let token = await loginToERP();

  try {
    return await action(token);
  } catch (error) {
    if (!isLoginOutError(error)) {
      throw error;
    }

    console.warn('[ERP Proxy] Token expired, retrying with a fresh login.');
    clearCachedToken();
    token = await loginToERP(true);
    return await action(token);
  }
}

async function withFreshErpToken<T>(action: (token: string) => Promise<T>): Promise<T> {
  clearCachedToken();
  let token = await loginToERP(true);

  try {
    return await action(token);
  } catch (error) {
    if (!isLoginOutError(error)) {
      throw error;
    }

    console.warn('[ERP Proxy] Token expired during fresh query, retrying once more.');
    clearCachedToken();
    token = await loginToERP(true);
    return await action(token);
  }
}

router.post('/material/add', async (req, res) => {
  try {
    console.log('[ERP Proxy] material/add, body:', JSON.stringify(req.body, null, 2));

    const response = await withErpToken((token) =>
      axios.post(`${ERP_BASE_URL}/material/add`, req.body, {
        headers: {
          'x-access-token': token,
          'Content-Type': 'application/json',
        },
      })
    );

    console.log('[ERP Proxy] material/add response:', response.data);
    res.json(response.data);
  } catch (error: any) {
    console.error('[ERP Proxy] material/add error:', error.response?.data || error.message);
    res.status(500).json({
      code: 500,
      data: { message: error.response?.data?.data?.message || error.message },
    });
  }
});

router.get('/material/list', async (req, res) => {
  try {
    const rawQuery = { ...req.query } as Record<string, any>;
    const nextQuery = { ...req.query } as Record<string, any>;

    if (!nextQuery.search) {
      const materialParam = String(nextQuery.keyword || nextQuery.materialParam || '').trim();
      if (materialParam) {
        nextQuery.search = JSON.stringify({
          materialParam,
        });
        delete nextQuery.keyword;
      }
    }

    console.log('[ERP Proxy] material/list query:', {
      rawQuery,
      normalizedSearch: nextQuery.search || '',
    });

    const response = await withFreshErpToken((token) =>
      axios.get(`${ERP_BASE_URL}/material/list`, {
        params: nextQuery,
        headers: {
          'x-access-token': token,
          'Content-Type': 'application/json',
        },
      })
    );

    const rows = response.data?.data?.rows || response.data?.data?.list || [];
    console.log('[ERP Proxy] material/list result:', {
      count: Array.isArray(rows) ? rows.length : 0,
    });

    res.json(response.data);
  } catch (error: any) {
    console.error('[ERP Proxy] material/list error:', error.response?.data || error.message);
    res.status(500).json({
      code: 500,
      data: { message: error.response?.data?.data?.message || error.message },
    });
  }
});

router.post('/depotHead/addDepotHead', async (req, res) => {
  try {
    const body = req.body || {};

    const response = await withFreshErpToken(async (token) => {
      const rows = Array.isArray(body.rows) ? body.rows : [];
      const enrichedRows = await enrichDepotRows(token, rows);
      const requestBody = {
        ...body,
        rows: enrichedRows,
      };

      console.log('[ERP Proxy] depotHead/addDepotHead, body:', JSON.stringify(requestBody, null, 2));

      const depotResponse = await axios.post(`${ERP_BASE_URL}/depotHead/addDepotHead`, requestBody, {
        headers: {
          'x-access-token': token,
          'Content-Type': 'application/json',
        },
      });

      console.log('[ERP Proxy] depotHead/addDepotHead response:', depotResponse.data);

      if (depotResponse.data?.code === 200 && enrichedRows.length > 0) {
        try {
          const firstRow = enrichedRows[0];
          const barcode = String(firstRow.barCode || firstRow.mBarCode || '').trim();
          const depotId = String(firstRow.depotId || '');
          const type = requestBody?.info?.type || '入库';
          const subType = requestBody?.info?.subType || '采购';

          if (barcode && depotId) {
            const headerId = await findDepotHeadIdByBarcode(token, barcode, depotId, type, subType);
            if (headerId) {
              const auditResult = await auditDepotHead(token, headerId);
              console.log('[ERP Proxy] depotHead/batchSetStatus response:', auditResult);
            } else {
              console.warn('[ERP Proxy] No depot head id found for audit.');
            }
          }
        } catch (auditError: any) {
          console.warn('[ERP Proxy] Auto audit skipped:', auditError.response?.data || auditError.message);
        }
      }

      return depotResponse;
    });

    res.json(response.data);
  } catch (error: any) {
    console.error('[ERP Proxy] depotHead/addDepotHead error:', error.response?.data || error.message);
    res.status(500).json({
      code: 500,
      data: { message: error.response?.data?.data?.message || error.message },
    });
  }
});

export default router;
