(() => {
  'use strict';

  const STORAGE_KEY = 'minimal_todo_tasks_v1';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STATUSES = ['todo', 'process', 'done'];
  const PRIORITIES = ['high', 'medium', 'low'];

  const PRIORITY_RANK = {
    high: 0,
    medium: 1,
    low: 2,
  };

  const PRIORITY_LABELS = {
    high: 'High',
    medium: 'Medium',
    low: 'Low',
  };

  const CATEGORY_LABELS = {
    work: '工作',
    life: '生活',
  };

  /**
   * @typedef {'todo'|'process'|'done'} TaskStatus
   * @typedef {'high'|'medium'|'low'} TaskPriority
   * @typedef {{id: string, title: string, assignee: string, category: 'work'|'life', priority: TaskPriority, status: TaskStatus, completed: boolean, createdAt: number}} Task
   */

  /** @type {Task[]} */
  let tasks = [];
  let activeFilter = 'all';
  let draggedTaskId = null;
  /** @type {{cardId: string, position: 'before'|'after'} | null} */
  let dropIndicator = null;

  // DOM References
  const todayDateEl = document.getElementById('today-date');
  const taskForm = document.getElementById('task-form');
  const titleInput = document.getElementById('task-title-input');
  const assigneeInput = document.getElementById('task-assignee-input');
  const filterTabs = document.querySelectorAll('.filter-tab');
  const countAllEl = document.getElementById('count-all');
  const countWorkEl = document.getElementById('count-work');
  const countLifeEl = document.getElementById('count-life');
  const remainingTextEl = document.getElementById('remaining-text');
  const clearCompletedBtn = document.getElementById('btn-clear-completed');

  const columns = document.querySelectorAll('.board-column');
  const columnLists = {
    todo: document.getElementById('list-todo'),
    process: document.getElementById('list-process'),
    done: document.getElementById('list-done'),
  };
  const columnCounts = {
    todo: document.getElementById('count-col-todo'),
    process: document.getElementById('count-col-process'),
    done: document.getElementById('count-col-done'),
  };
  const columnEmpties = {
    todo: document.getElementById('empty-todo'),
    process: document.getElementById('empty-process'),
    done: document.getElementById('empty-done'),
  };

  function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function formatTodayDate() {
    try {
      return new Intl.DateTimeFormat('zh-TW', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        weekday: 'long',
      }).format(new Date());
    } catch {
      return new Date().toLocaleDateString();
    }
  }

  function sanitizeTask(item) {
    if (!item || typeof item !== 'object') return null;
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (!title) return null;

    const category = item.category === 'life' ? 'life' : 'work';
    const assignee = typeof item.assignee === 'string' ? item.assignee.trim() : '';
    const id = typeof item.id === 'string' && item.id ? item.id : generateId();
    /** @type {TaskPriority} */
    const priority = PRIORITIES.includes(item.priority) ? item.priority : 'medium';

    /** @type {TaskStatus} */
    let status;
    if (STATUSES.includes(item.status)) {
      status = item.status;
    } else {
      status = item.completed ? 'done' : 'todo';
    }

    const completed = status === 'done';
    const createdAt = typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
      ? item.createdAt
      : Date.now();

    return { id, title, assignee, category, priority, status, completed, createdAt };
  }

  function sortTasksByPriority() {
    tasks.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
  }

  function loadTasks() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map(sanitizeTask).filter(Boolean);
    } catch {
      return [];
    }
  }

  function saveTasks() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // Ignore storage write errors (e.g., private browsing quota)
    }
  }

  function createSvgElement(viewBox, paths) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');

    paths.forEach(({ tag, attrs }) => {
      const el = document.createElementNS(SVG_NS, tag);
      Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
      svg.appendChild(el);
    });

    return svg;
  }

  function createCheckIcon() {
    return createSvgElement('0 0 12 12', [
      {
        tag: 'path',
        attrs: {
          d: 'M2.5 6.2L4.9 8.6L9.5 3.6',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
      },
    ]);
  }

  function createUserIcon() {
    return createSvgElement('0 0 14 14', [
      {
        tag: 'circle',
        attrs: {
          cx: '7',
          cy: '4.6',
          r: '2.3',
          stroke: 'currentColor',
          'stroke-width': '1.3',
        },
      },
      {
        tag: 'path',
        attrs: {
          d: 'M2.75 11.6C3.25 9.65 4.85 8.6 7 8.6C9.15 8.6 10.75 9.65 11.25 11.6',
          stroke: 'currentColor',
          'stroke-width': '1.3',
          'stroke-linecap': 'round',
        },
      },
    ]);
  }

  function createDeleteIcon() {
    return createSvgElement('0 0 16 16', [
      {
        tag: 'path',
        attrs: {
          d: 'M4.5 4.5L11.5 11.5M11.5 4.5L4.5 11.5',
          stroke: 'currentColor',
          'stroke-width': '1.5',
          'stroke-linecap': 'round',
        },
      },
    ]);
  }

  function getSelectedCategory() {
    const checked = taskForm.querySelector('input[name="category"]:checked');
    return checked && checked.value === 'life' ? 'life' : 'work';
  }

  function getSelectedPriority() {
    const checked = taskForm.querySelector('input[name="priority"]:checked');
    return checked && PRIORITIES.includes(checked.value) ? checked.value : 'medium';
  }

  function getVisibleTasks() {
    if (activeFilter === 'all') return tasks;
    return tasks.filter((task) => task.category === activeFilter);
  }

  function clearDropIndicators() {
    dropIndicator = null;
    columns.forEach((col) => col.classList.remove('is-drag-over'));
    STATUSES.forEach((status) => {
      const list = columnLists[status];
      if (!list) return;
      Array.from(list.children).forEach((card) => {
        card.classList.remove('is-drop-before', 'is-drop-after');
      });
    });
  }

  function createTaskCard(task) {
    const li = document.createElement('li');
    li.className = `task-card${task.status === 'done' ? ' is-completed' : ''}`;
    li.dataset.id = task.id;
    li.dataset.status = task.status;
    li.draggable = true;

    // Drag events on card
    li.addEventListener('dragstart', (event) => {
      draggedTaskId = task.id;
      li.classList.add('is-dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', task.id);
      }
    });

    li.addEventListener('dragend', () => {
      draggedTaskId = null;
      li.classList.remove('is-dragging');
      clearDropIndicators();
    });

    li.addEventListener('dragover', (event) => {
      if (!draggedTaskId || draggedTaskId === task.id) return;
      event.preventDefault();

      let position = 'after';
      if (typeof li.getBoundingClientRect === 'function' && typeof event.clientY === 'number') {
        const rect = li.getBoundingClientRect();
        const midpoint = rect.top + rect.height / 2;
        position = event.clientY < midpoint ? 'before' : 'after';
      }

      clearDropIndicators();
      const parentCol = li.closest ? li.closest('.board-column') : null;
      if (parentCol) parentCol.classList.add('is-drag-over');

      dropIndicator = { cardId: task.id, position };
      li.classList.add(position === 'before' ? 'is-drop-before' : 'is-drop-after');
    });

    // Checkbox toggle button
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'task-checkbox-btn';
    toggleBtn.setAttribute('role', 'checkbox');
    toggleBtn.setAttribute('aria-checked', String(task.status === 'done'));
    toggleBtn.setAttribute(
      'aria-label',
      `${task.status === 'done' ? '移回 To-do' : '標記為 Done'}：${task.title}`
    );
    toggleBtn.appendChild(createCheckIcon());
    toggleBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      toggleTaskDone(task.id);
    });

    // Task content
    const body = document.createElement('div');
    body.className = 'task-body';

    const titleEl = document.createElement('p');
    titleEl.className = 'task-title';
    titleEl.textContent = task.title;

    const metaEl = document.createElement('div');
    metaEl.className = 'task-meta';

    const priorityBadge = document.createElement('span');
    priorityBadge.className = `badge badge-priority badge-priority-${task.priority}`;
    priorityBadge.textContent = PRIORITY_LABELS[task.priority];
    metaEl.appendChild(priorityBadge);

    const categoryBadge = document.createElement('span');
    categoryBadge.className = `badge badge-${task.category}`;
    categoryBadge.textContent = CATEGORY_LABELS[task.category];
    metaEl.appendChild(categoryBadge);

    if (task.assignee) {
      const assigneeBadge = document.createElement('span');
      assigneeBadge.className = 'badge badge-assignee';
      assigneeBadge.appendChild(createUserIcon());

      const assigneeName = document.createElement('span');
      assigneeName.textContent = task.assignee;
      assigneeBadge.appendChild(assigneeName);
      metaEl.appendChild(assigneeBadge);
    }

    body.appendChild(titleEl);
    body.appendChild(metaEl);

    // Delete button
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn-delete';
    deleteBtn.setAttribute('aria-label', `刪除任務：${task.title}`);
    deleteBtn.title = '刪除任務';
    deleteBtn.appendChild(createDeleteIcon());
    deleteBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      deleteTask(task.id);
    });

    li.appendChild(toggleBtn);
    li.appendChild(body);
    li.appendChild(deleteBtn);

    return li;
  }

  function updateSummaryAndFilters() {
    const workCount = tasks.filter((t) => t.category === 'work').length;
    const lifeCount = tasks.filter((t) => t.category === 'life').length;
    const doneCount = tasks.filter((t) => t.status === 'done').length;
    const remainingCount = tasks.length - doneCount;

    countAllEl.textContent = String(tasks.length);
    countWorkEl.textContent = String(workCount);
    countLifeEl.textContent = String(lifeCount);

    remainingTextEl.textContent = `${remainingCount} 項未完成`;

    if (doneCount > 0) {
      clearCompletedBtn.hidden = false;
      clearCompletedBtn.textContent = `清除已完成 (${doneCount})`;
    } else {
      clearCompletedBtn.hidden = true;
    }

    filterTabs.forEach((tab) => {
      const isSelected = tab.dataset.filter === activeFilter;
      tab.classList.toggle('is-active', isSelected);
      tab.setAttribute('aria-selected', String(isSelected));
    });
  }

  function render() {
    updateSummaryAndFilters();

    const visibleTasks = getVisibleTasks();

    STATUSES.forEach((status) => {
      const listEl = columnLists[status];
      const countEl = columnCounts[status];
      const emptyEl = columnEmpties[status];
      const colTasks = visibleTasks.filter((task) => task.status === status);

      listEl.textContent = '';
      countEl.textContent = String(colTasks.length);

      if (colTasks.length === 0) {
        emptyEl.hidden = false;
        return;
      }

      emptyEl.hidden = true;
      const fragment = document.createDocumentFragment();
      colTasks.forEach((task) => {
        fragment.appendChild(createTaskCard(task));
      });
      listEl.appendChild(fragment);
    });
  }

  function addTask(title, assignee, category, priority) {
    /** @type {Task} */
    const newTask = {
      id: generateId(),
      title,
      assignee,
      category,
      priority,
      status: 'todo',
      completed: false,
      createdAt: Date.now(),
    };

    tasks.unshift(newTask);
    sortTasksByPriority();

    if (activeFilter !== 'all' && activeFilter !== category) {
      activeFilter = category;
    }

    saveTasks();
    render();
  }

  function moveTask(taskId, targetStatus, targetCardId = null, position = 'after') {
    if (!STATUSES.includes(targetStatus)) return;
    const fromIndex = tasks.findIndex((task) => task.id === taskId);
    if (fromIndex === -1) return;

    const [moved] = tasks.splice(fromIndex, 1);
    moved.status = targetStatus;
    moved.completed = targetStatus === 'done';

    if (targetCardId && targetCardId !== taskId) {
      const targetIndex = tasks.findIndex((task) => task.id === targetCardId);
      if (targetIndex !== -1) {
        const insertIndex = position === 'before' ? targetIndex : targetIndex + 1;
        tasks.splice(insertIndex, 0, moved);
      } else {
        tasks.push(moved);
      }
    } else {
      tasks.push(moved);
    }

    sortTasksByPriority();
    saveTasks();
    render();
  }

  function toggleTaskDone(id) {
    const target = tasks.find((task) => task.id === id);
    if (!target) return;

    const nextStatus = target.status === 'done' ? 'todo' : 'done';
    target.status = nextStatus;
    target.completed = nextStatus === 'done';

    sortTasksByPriority();
    saveTasks();
    render();
  }

  function deleteTask(id) {
    tasks = tasks.filter((task) => task.id !== id);
    saveTasks();
    render();
  }

  function clearCompletedTasks() {
    const nextTasks = tasks.filter((task) => task.status !== 'done');
    if (nextTasks.length === tasks.length) return;
    tasks = nextTasks;
    saveTasks();
    render();
  }

  function bindColumnDropZones() {
    columns.forEach((column) => {
      const targetStatus = column.dataset.status;

      column.addEventListener('dragover', (event) => {
        event.preventDefault();
        if (event.dataTransfer) {
          event.dataTransfer.dropEffect = 'move';
        }
        column.classList.add('is-drag-over');
      });

      column.addEventListener('dragleave', (event) => {
        if (
          event.relatedTarget &&
          typeof column.contains === 'function' &&
          column.contains(event.relatedTarget)
        ) {
          return;
        }
        column.classList.remove('is-drag-over');
      });

      column.addEventListener('drop', (event) => {
        event.preventDefault();
        const taskId =
          draggedTaskId ||
          (event.dataTransfer ? event.dataTransfer.getData('text/plain') : '');

        const indicator = dropIndicator;
        draggedTaskId = null;
        clearDropIndicators();

        if (!taskId || !targetStatus) return;

        // Only apply card-level insertion if that target card is in the dropped column
        const validIndicator =
          indicator &&
          tasks.some((t) => t.id === indicator.cardId && t.status === targetStatus)
            ? indicator
            : null;

        moveTask(
          taskId,
          targetStatus,
          validIndicator ? validIndicator.cardId : null,
          validIndicator ? validIndicator.position : 'after'
        );
      });
    });
  }

  function bindEvents() {
    taskForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const title = titleInput.value.trim();
      const assignee = assigneeInput.value.trim();
      const category = getSelectedCategory();
      const priority = getSelectedPriority();

      if (!title) {
        titleInput.classList.add('is-invalid');
        titleInput.focus();
        return;
      }

      titleInput.classList.remove('is-invalid');
      addTask(title, assignee, category, priority);
      titleInput.value = '';
      assigneeInput.value = '';
      titleInput.focus();
    });

    titleInput.addEventListener('input', () => {
      if (titleInput.classList.contains('is-invalid') && titleInput.value.trim()) {
        titleInput.classList.remove('is-invalid');
      }
    });

    filterTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        const nextFilter = tab.dataset.filter;
        if (!nextFilter || nextFilter === activeFilter) return;
        activeFilter = nextFilter;
        render();
      });
    });

    clearCompletedBtn.addEventListener('click', clearCompletedTasks);
    bindColumnDropZones();
  }

  function init() {
    todayDateEl.textContent = formatTodayDate();
    tasks = loadTasks();
    sortTasksByPriority();
    bindEvents();
    render();
  }

  init();
})();
