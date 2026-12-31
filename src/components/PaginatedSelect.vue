<template>
  <el-select-v2
    ref="selectRef"
    :model-value="modelValue"
    :options="mergedOptions"
    :props="fieldProps"
    :multiple="multiple"
    :clearable="clearable"
    :disabled="disabled"
    :placeholder="placeholder"
    :collapse-tags="collapseTags"
    :collapse-tags-tooltip="collapseTagsTooltip"
    :loading="loading"
    :remote-method="handleRemoteSearch"
    :reserve-keyword="remoteReserveKeyword"
    :height="dropdownHeight"
    :item-height="itemHeight"
    :popper-class="popperClassName"
    filterable
    remote
    loading-text="正在查询数据..."
    no-data-text="暂无匹配数据"
    no-match-text="暂无匹配数据"
    class="paginated-select"
    @update:model-value="handleModelValueUpdate"
    @change="handleSelectChange"
    @clear="handleClear"
    @visible-change="handleVisibleChange"
    @end-reached="handleEndReached"
  >
    <!-- 虚拟列表单行选项插槽 -->
    <template #default="{ item }">
      <slot name="option" :item="item">
        <span>{{ item[labelKey] }}</span>
      </slot>
    </template>

    <!-- 下拉列表底部状态提示（加载更多 / 没有更多 / 异常重试） -->
    <template v-if="options.length > 0 || errorMessage" #footer>
      <div class="paginated-select__footer">
        <span v-if="loadingMore" class="paginated-select__status paginated-select__status--loading">
          正在加载下一页...
        </span>
        <button
          v-else-if="errorMessage"
          type="button"
          class="paginated-select__retry-btn"
          @click.stop="retryLoad"
        >
          {{ errorMessage }}（点击重试）
        </button>
        <span v-else-if="hasMore" class="paginated-select__status">
          继续向下滚动加载更多（已加载 {{ options.length.toLocaleString() }}<template v-if="total !== null"> / {{ total.toLocaleString() }}</template> 条）
        </span>
        <span v-else class="paginated-select__status paginated-select__status--done">
          已加载全部数据（共 {{ options.length.toLocaleString() }} 条）
        </span>
      </div>
    </template>
  </el-select-v2>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'

// 全局递增 ID，确保多实例弹出层类名互不冲突
let instanceCounter = 0

const props = defineProps({
  /** 绑定值（单选为标量，多选为数组） */
  modelValue: {
    type: [String, Number, Array, null],
    default: null
  },
  /** 异步分页请求函数，入参 { keyword, page, pageSize }，返回 { list, total?, hasMore? } */
  fetchMethod: {
    type: Function,
    required: true
  },
  /** 每页加载条数 */
  pageSize: {
    type: Number,
    default: 12
  },
  /** 远程搜索防抖延迟（毫秒） */
  debounceDelay: {
    type: Number,
    default: 300
  },
  /** 选项唯一值字段名 */
  valueKey: {
    type: String,
    default: 'id'
  },
  /** 选项展示文本字段名 */
  labelKey: {
    type: String,
    default: 'name'
  },
  /** 选项禁用状态字段名 */
  disabledKey: {
    type: String,
    default: 'disabled'
  },
  /** 虚拟列表下拉容器高度（像素） */
  dropdownHeight: {
    type: Number,
    default: 274
  },
  /** 虚拟列表单行选项高度（像素） */
  itemHeight: {
    type: Number,
    default: 34
  },
  /** 是否多选 */
  multiple: {
    type: Boolean,
    default: false
  },
  /** 是否可清空 */
  clearable: {
    type: Boolean,
    default: true
  },
  /** 是否禁用组件 */
  disabled: {
    type: Boolean,
    default: false
  },
  /** 输入框占位文本 */
  placeholder: {
    type: String,
    default: '请输入关键词搜索或下拉选择'
  },
  /** 多选时是否折叠标签 */
  collapseTags: {
    type: Boolean,
    default: false
  },
  /** 多选折叠标签时是否悬浮显示全部标签 */
  collapseTagsTooltip: {
    type: Boolean,
    default: false
  },
  /** 多选模式下选中一个选项后是否保留当前搜索关键词 */
  remoteReserveKeyword: {
    type: Boolean,
    default: true
  },
  /** 展开下拉框时若列表为空是否自动加载第一页 */
  loadOnOpen: {
    type: Boolean,
    default: true
  },
  /** 组件挂载后是否立即预加载第一页 */
  preload: {
    type: Boolean,
    default: false
  },
  /** 初始回显选项列表（当选中项不在第一页时，传入完整选项对象以保证正确回显） */
  initialOptions: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['update:modelValue', 'change', 'clear', 'visible-change', 'request-log'])

instanceCounter += 1
const popperInstanceClass = `paginated-select-popper-${instanceCounter}`
const popperClassName = `paginated-select-popper ${popperInstanceClass}`

const selectRef = ref(null)
// 使用 shallowRef 存储选项列表，避免 10w+ 条数据时深层 Proxy 代理造成性能损耗
const options = shallowRef([])
const total = ref(null)
const currentPage = ref(1)
const hasMore = ref(true)
const loading = ref(false)
const loadingMore = ref(false)
const errorMessage = ref('')
const currentKeyword = ref('')
const hasLoadedOnce = ref(false)

// 持久化当前列表主键集合，保证增量分页追加时查重复杂度为 O(pageSize)
const loadedKeySet = new Set()
// 缓存已选选项与初始回显选项，解决跨页回显丢失标签的问题
const cachedSelectedMap = new Map()
const cacheVersion = ref(0)

let debounceTimer = null
let requestSeq = 0
let popperRootEl = null

/**
 * 传递给 el-select-v2 的字段映射配置
 */
const fieldProps = computed(() => ({
  value: props.valueKey,
  label: props.labelKey,
  disabled: props.disabledKey
}))

/**
 * 同步外部传入的初始回显选项到缓存映射表中
 * @param {Array<Object>} list 初始选项数组
 */
function syncInitialOptions(list) {
  if (!Array.isArray(list) || list.length === 0) return
  let changed = false
  for (const item of list) {
    if (item && item[props.valueKey] !== undefined) {
      cachedSelectedMap.set(item[props.valueKey], item)
      changed = true
    }
  }
  if (changed) {
    cacheVersion.value += 1
  }
}

watch(
  () => props.initialOptions,
  (newList) => {
    syncInitialOptions(newList)
  },
  { immediate: true, deep: true }
)

/**
 * 合并当前分页列表与未出现在当前列表中的已选回显项，确保跨页值在挂载或重置时也能显示中文名称
 */
const mergedOptions = computed(() => {
  void cacheVersion.value

  if (currentKeyword.value !== '' && options.value.length > 0) {
    return options.value
  }

  const selectedValues = Array.isArray(props.modelValue)
    ? props.modelValue
    : props.modelValue !== null && props.modelValue !== undefined && props.modelValue !== ''
      ? [props.modelValue]
      : []

  const missingSelected = []
  for (const val of selectedValues) {
    if (!loadedKeySet.has(val) && cachedSelectedMap.has(val)) {
      missingSelected.push(cachedSelectedMap.get(val))
    }
  }

  return missingSelected.length > 0 ? [...missingSelected, ...options.value] : options.value
})

/**
 * 记录并触发请求日志事件（便于调试与状态监控）
 * @param {string} type 日志类型
 * @param {Object} detail 日志详情
 */
function emitRequestLog(type, detail) {
  emit('request-log', {
    timestamp: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    type,
    ...detail
  })
}

/**
 * 执行分页数据请求（支持首屏加载、关键词重置搜索及滚动追加下一页）
 * @param {Object} config 请求配置
 * @param {string} config.keyword 搜索关键词
 * @param {number} config.page 目标页码
 * @param {boolean} config.append 是否追加到现有列表末尾
 * @returns {Promise<void>}
 */
async function fetchPageData({ keyword, page, append }) {
  const currentSeq = ++requestSeq
  errorMessage.value = ''

  if (append) {
    loadingMore.value = true
  } else {
    loading.value = true
  }

  emitRequestLog('start', { keyword, page, append })

  try {
    const response = await props.fetchMethod({
      keyword,
      page,
      pageSize: props.pageSize
    })

    // 若期间发起了更新的请求，丢弃当前过期响应，防止竞态覆盖
    if (currentSeq !== requestSeq) {
      return
    }

    const list = Array.isArray(response?.list) ? response.list : []
    const responseTotal = typeof response?.total === 'number' ? response.total : null
    const responseHasMore =
      typeof response?.hasMore === 'boolean'
        ? response.hasMore
        : responseTotal !== null
          ? page * props.pageSize < responseTotal
          : list.length >= props.pageSize

    if (append) {
      // 仅对新增页做 O(pageSize) 查重，避免全量重建 Set 影响大数据性能
      const uniqueNewItems = []
      for (const item of list) {
        const key = item[props.valueKey]
        if (!loadedKeySet.has(key)) {
          loadedKeySet.add(key)
          uniqueNewItems.push(item)
        }
      }
      if (uniqueNewItems.length > 0) {
        options.value = options.value.concat(uniqueNewItems)
        const firstNewIndex = mergedOptions.value.length - uniqueNewItems.length
        restoreScrollToNewPage(firstNewIndex)
      }
    } else {
      loadedKeySet.clear()
      for (const item of list) {
        loadedKeySet.add(item[props.valueKey])
      }
      options.value = list
    }

    // 同步更新已选对象缓存中的最新引用
    for (const item of list) {
      const key = item[props.valueKey]
      if (cachedSelectedMap.has(key)) {
        cachedSelectedMap.set(key, item)
      }
    }

    total.value = responseTotal
    currentPage.value = page
    hasMore.value = responseHasMore
    hasLoadedOnce.value = true

    emitRequestLog('success', {
      keyword,
      page,
      count: list.length,
      total: responseTotal,
      hasMore: responseHasMore
    })
  } catch (err) {
    if (currentSeq !== requestSeq) {
      return
    }
    errorMessage.value = err?.message || '数据加载失败'
    emitRequestLog('error', {
      keyword,
      page,
      message: errorMessage.value
    })
  } finally {
    if (currentSeq === requestSeq) {
      loading.value = false
      loadingMore.value = false
    }
  }
}

/**
 * 分页追加后恢复滚动位置到新加载数据的第一条
 * 说明：el-select-v2 内部会在 filteredOptions 变更后的 nextTick 自动调用 resetScrollTop() 置顶，
 * 因此需等待两轮 nextTick 后再将滚动位置定位到新增页首条，覆盖其置顶行为。
 * @param {number} firstNewIndex 新增页第一条数据在 mergedOptions 中的索引
 * @returns {Promise<void>}
 */
async function restoreScrollToNewPage(firstNewIndex) {
  if (firstNewIndex <= 0) return
  await nextTick()
  await nextTick()

  const listEl = document.querySelector(`.${popperInstanceClass} .el-select-dropdown__list`)
  if (listEl) {
    listEl.scrollTop = firstNewIndex * props.itemHeight
  } else {
    selectRef.value?.scrollTo?.(firstNewIndex)
  }
}

/**
 * 远程搜索回调（带防抖，关键词变更时重置页码至第 1 页）
 * @param {string} query 用户输入的搜索关键词
 */
function handleRemoteSearch(query) {
  const normalized = typeof query === 'string' ? query : ''
  currentKeyword.value = normalized

  if (debounceTimer) {
    clearTimeout(debounceTimer)
  }

  debounceTimer = setTimeout(() => {
    fetchPageData({
      keyword: normalized,
      page: 1,
      append: false
    })
  }, props.debounceDelay)
}

/**
 * 加载下一页数据
 */
function loadNextPage() {
  if (loading.value || loadingMore.value || !hasMore.value || errorMessage.value) {
    return
  }
  fetchPageData({
    keyword: currentKeyword.value,
    page: currentPage.value + 1,
    append: true
  })
}

/**
 * 响应 el-select-v2 原生虚拟滚动触底事件
 * @param {string} direction 滚动触底方向（'bottom' | 'top' | 'left' | 'right'）
 */
function handleEndReached(direction) {
  if (direction === 'bottom') {
    loadNextPage()
  }
}

/**
 * 请求失败后的手动重试处理
 */
function retryLoad() {
  const targetPage = options.value.length > 0 ? currentPage.value + 1 : 1
  fetchPageData({
    keyword: currentKeyword.value,
    page: targetPage,
    append: options.value.length > 0
  })
}

/**
 * 阻止下拉面板内的鼠标滚轮事件穿透到外层页面滚动条
 * 说明：el-select-v2 内部虚拟列表在未触及边界时会自行消费滚轮并 preventDefault；
 * 当触及顶/底边界、加载等待中或鼠标位于 footer 等非滚动区时，由此处统一阻止默认页面滚动。
 * @param {WheelEvent} event 滚轮事件对象
 */
function handlePopperWheel(event) {
  if (event.ctrlKey) {
    return
  }
  event.preventDefault()
}

/**
 * 绑定下拉弹出层的滚轮防穿透监听
 * @returns {Promise<void>}
 */
async function bindPopperWheelGuard() {
  await nextTick()
  const el = document.querySelector(`.${popperInstanceClass}`)
  if (el && el !== popperRootEl) {
    unbindPopperWheelGuard()
    popperRootEl = el
    popperRootEl.addEventListener('wheel', handlePopperWheel, { passive: false })
  }
}

/**
 * 解绑下拉弹出层的滚轮防穿透监听
 */
function unbindPopperWheelGuard() {
  if (popperRootEl) {
    popperRootEl.removeEventListener('wheel', handlePopperWheel)
    popperRootEl = null
  }
}

/**
 * 下拉框展开/收起状态变化处理
 * @param {boolean} visible 是否展开
 */
function handleVisibleChange(visible) {
  emit('visible-change', visible)

  if (visible) {
    bindPopperWheelGuard()
    // 首次打开且开启 loadOnOpen，或单选模式下上次搜索后重新展开时恢复第一页
    if ((!hasLoadedOnce.value && props.loadOnOpen) || (!props.multiple && currentKeyword.value !== '')) {
      currentKeyword.value = ''
      fetchPageData({
        keyword: '',
        page: 1,
        append: false
      })
    }
  } else {
    unbindPopperWheelGuard()
  }
}

/**
 * 同步更新 v-model 绑定值并缓存当前选中的完整选项对象
 * @param {string|number|Array|null} value 最新的选中值
 */
function handleModelValueUpdate(value) {
  const values = Array.isArray(value)
    ? value
    : value !== null && value !== undefined && value !== ''
      ? [value]
      : []

  for (const val of values) {
    if (!cachedSelectedMap.has(val)) {
      const matched = options.value.find((item) => item[props.valueKey] === val)
      if (matched) {
        cachedSelectedMap.set(val, matched)
      }
    }
  }
  cacheVersion.value += 1
  emit('update:modelValue', value)
}

/**
 * 选中值变更事件透传，同时附带完整选项对象
 * @param {string|number|Array|null} value 最新的选中值
 */
function handleSelectChange(value) {
  const selectedObjects = Array.isArray(value)
    ? value.map((v) => cachedSelectedMap.get(v)).filter(Boolean)
    : cachedSelectedMap.get(value) || null

  emit('change', value, selectedObjects)
}

/**
 * 清空按钮点击处理：重置搜索关键词并恢复默认第一页
 */
function handleClear() {
  currentKeyword.value = ''
  emit('clear')
  fetchPageData({
    keyword: '',
    page: 1,
    append: false
  })
}

/**
 * 主动刷新组件数据（重置搜索词与页码并重新加载第一页）
 * @returns {Promise<void>}
 */
function refresh() {
  currentKeyword.value = ''
  return fetchPageData({
    keyword: '',
    page: 1,
    append: false
  })
}

onMounted(() => {
  if (props.preload) {
    fetchPageData({
      keyword: '',
      page: 1,
      append: false
    })
  }
})

onBeforeUnmount(() => {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  unbindPopperWheelGuard()
})

defineExpose({
  refresh,
  selectRef
})
</script>

<style scoped>
.paginated-select {
  width: 100%;
}

.paginated-select__footer {
  padding: 6px 12px;
  text-align: center;
  font-size: 12px;
  color: #909399;
  border-top: 1px solid #f0f2f5;
  background-color: #fafafa;
}

.paginated-select__status--loading {
  color: #409eff;
}

.paginated-select__status--done {
  color: #a8abb2;
}

.paginated-select__retry-btn {
  padding: 2px 8px;
  border: none;
  background: transparent;
  color: #f56c6c;
  font-size: 12px;
  cursor: pointer;
}

.paginated-select__retry-btn:hover {
  text-decoration: underline;
}
</style>

<style>
/* 弹出层默认挂载至 body，通过公共类名补充 CSS 滚动链隔离 */
.paginated-select-popper,
.paginated-select-popper .el-select-dropdown__list {
  overscroll-behavior: contain;
}
</style>
