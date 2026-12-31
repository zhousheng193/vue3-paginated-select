/**
 * 部门与岗位基础字典，用于生成拟真的测试用户数据
 */
const DEPARTMENTS = ['基础架构部', '前端研发部', '智能平台部', '产品设计部', '质量保障部', '数据中心']
const ROLES = ['高级工程师', '技术专家', '产品经理', 'UI 设计师', '测试工程师', '架构师']
const SURNAMES = ['张', '李', '王', '刘', '陈', '杨', '赵', '黄', '周', '吴', '徐', '孙', '胡', '朱', '高', '林']
const GIVEN_NAMES = ['明', '宇', '晨', '思远', '子涵', '浩然', '欣怡', '嘉诚', '文博', '梓萱', '俊杰', '语嫣']

/**
 * 生成模拟用户列表数据
 * @param {number} count 生成的用户总数
 * @returns {Array<Object>} 模拟用户对象数组
 */
function createMockUsers(count = 68) {
  const users = []
  for (let i = 1; i <= count; i++) {
    const surname = SURNAMES[(i - 1) % SURNAMES.length]
    const givenName = GIVEN_NAMES[(i * 3) % GIVEN_NAMES.length]
    const department = DEPARTMENTS[(i - 1) % DEPARTMENTS.length]
    const role = ROLES[(i * 2) % ROLES.length]
    const employeeNo = `EMP${String(1000 + i)}`
    users.push({
      id: i,
      name: `${surname}${givenName} (${employeeNo})`,
      shortName: `${surname}${givenName}`,
      employeeNo,
      department,
      role,
      // 模拟少量禁用选项，验证禁用态展示
      disabled: i % 19 === 0
    })
  }
  return users
}

const MOCK_USER_DATABASE = createMockUsers(68)

// 惰性缓存的 10w+ 压测数据集，避免页面初始化时无谓占用内存
let largeMockDatabase = null

/**
 * 获取或生成 100,000 条模拟用户数据（用于虚拟滚动性能压测）
 * @returns {Array<Object>} 10w 条模拟用户对象数组
 */
function getLargeMockDatabase() {
  if (!largeMockDatabase) {
    largeMockDatabase = createMockUsers(100000)
  }
  return largeMockDatabase
}

/**
 * 异步延迟辅助函数
 * @param {number} ms 延迟毫秒数
 * @returns {Promise<void>}
 */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 分页异步查询用户列表（模拟后端接口）
 * @param {Object} params 查询参数
 * @param {string} [params.keyword=''] 搜索关键词（支持姓名、工号、部门匹配）
 * @param {number} [params.page=1] 当前页码（从 1 开始）
 * @param {number} [params.pageSize=12] 每页条数
 * @param {boolean} [params.simulateError=false] 是否模拟接口异常
 * @param {boolean} [params.useLargeDataset=false] 是否使用 10w 条压测数据集
 * @returns {Promise<{list: Array<Object>, total: number, page: number, pageSize: number, hasMore: boolean}>} 分页响应结果
 */
export async function fetchUserPage({
  keyword = '',
  page = 1,
  pageSize = 12,
  simulateError = false,
  useLargeDataset = false
} = {}) {
  // 模拟 250ms ~ 500ms 的随机网络延迟
  const latency = 250 + Math.floor(Math.random() * 250)
  await delay(latency)

  if (simulateError) {
    throw new Error('模拟网络请求失败，请点击重试')
  }

  const sourceList = useLargeDataset ? getLargeMockDatabase() : MOCK_USER_DATABASE
  const normalizedKeyword = keyword.trim().toLowerCase()
  const filtered = normalizedKeyword
    ? sourceList.filter((item) => {
        return (
          item.name.toLowerCase().includes(normalizedKeyword) ||
          item.department.toLowerCase().includes(normalizedKeyword) ||
          item.role.toLowerCase().includes(normalizedKeyword)
        )
      })
    : sourceList

  const total = filtered.length
  const start = (page - 1) * pageSize
  const end = start + pageSize
  const list = filtered.slice(start, end)
  const hasMore = end < total

  return {
    list,
    total,
    page,
    pageSize,
    hasMore
  }
}

/**
 * 根据用户 ID 获取用户详情（用于演示编辑场景下的初始回显）
 * @param {number} id 用户 ID
 * @returns {Object|undefined} 匹配的用户对象
 */
export function getMockUserById(id) {
  return MOCK_USER_DATABASE.find((item) => item.id === id)
}
