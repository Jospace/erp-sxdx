import express from 'express';
import axios from 'axios';

const router = express.Router();

const ERP_BASE_URL = 'http://8.140.249.32:35879/jshERP-boot';
const ERP_USERNAME = 'erptest001';
const ERP_PASSWORD = '123456';

let cachedToken: string | null = null;

async function loginToERP(): Promise<string> {
  if (cachedToken) {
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

// 代理：新增商品
router.post('/material/add', async (req, res) => {
  try {
    const token = await loginToERP();
    console.log('[ERP Proxy] material/add, body:', JSON.stringify(req.body, null, 2));

    const response = await axios.post(`${ERP_BASE_URL}/material/add`, req.body, {
      headers: {
        'x-access-token': token,
        'Content-Type': 'application/json',
      },
    });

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

// 代理：入库/出库
router.post('/depotHead/addDepotHead', async (req, res) => {
  try {
    const token = await loginToERP();
    console.log('[ERP Proxy] depotHead/addDepotHead, body:', JSON.stringify(req.body, null, 2));

    const response = await axios.post(`${ERP_BASE_URL}/depotHead/addDepotHead`, req.body, {
      headers: {
        'x-access-token': token,
        'Content-Type': 'application/json',
      },
    });

    console.log('[ERP Proxy] depotHead/addDepotHead response:', response.data);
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
