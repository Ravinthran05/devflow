function dateToInputValue(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseTaskCommand(command, now = new Date()) {
  return command
    .split(/[\n;]+/)
    .map(part => part.trim())
    .filter(Boolean)
    .map(part => {
      if (!/^(?:please\s+)?(?:(?:add|create|make)\b|(?:remind me to|remember to)\b)/i.test(part)) {
        return null
      }

      let title = part
      let priority = 'Medium'
      let dueDate = ''

      const priorityMatch = title.match(
        /\b(high|medium|low)\s+priority\b|\bpriority\s*(?:is|:)?\s*(high|medium|low)\b/i
      )
      if (priorityMatch) {
        priority = (priorityMatch[1] || priorityMatch[2]).toLowerCase()
        priority = priority.charAt(0).toUpperCase() + priority.slice(1)
        title = title.replace(priorityMatch[0], ' ')
      }

      let dueMatch = title.match(/\b(?:due\s+|by\s+)?(today|tomorrow)\b/i)
      if (dueMatch) {
        const due = new Date(now.getFullYear(), now.getMonth(), now.getDate())
        if (dueMatch[1].toLowerCase() === 'tomorrow') due.setDate(due.getDate() + 1)
        dueDate = dateToInputValue(due)
        title = title.replace(dueMatch[0], ' ')
      } else {
        dueMatch = title.match(/\b(?:in\s+|due\s+in\s+)(\d+)\s+days?\b/i)
        if (dueMatch) {
          const due = new Date(now.getFullYear(), now.getMonth(), now.getDate())
          due.setDate(due.getDate() + Number(dueMatch[1]))
          dueDate = dateToInputValue(due)
          title = title.replace(dueMatch[0], ' ')
        } else {
          dueMatch = title.match(/\b(?:by\s+|due\s+on\s+|due\s+)?(20\d{2}-\d{2}-\d{2})\b/i)
          if (dueMatch) {
            const candidate = new Date(`${dueMatch[1]}T00:00:00`)
            if (!Number.isNaN(candidate.getTime()) && dateToInputValue(candidate) === dueMatch[1]) {
              dueDate = dueMatch[1]
              title = title.replace(dueMatch[0], ' ')
            }
          } else {
            dueMatch = title.match(/\b(?:by\s+|due\s+on\s+|due\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i)
            if (dueMatch) {
              const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
              const due = new Date(now.getFullYear(), now.getMonth(), now.getDate())
              const targetDay = weekdays.indexOf(dueMatch[1].toLowerCase())
              due.setDate(due.getDate() + ((targetDay - due.getDay() + 7) % 7))
              dueDate = dateToInputValue(due)
              title = title.replace(dueMatch[0], ' ')
            }
          }
        }
      }

      title = title
        .replace(/^(?:please\s+)?(?:add|create|make)\s+(?:(?:a|an)\s+)?(?:(?:new)\s+)?(?:(?:high|medium|low)\s+priority\s+)?(?:task|todo)\b\s*/i, '')
        .replace(/^(?:please\s+)?(?:remind me to|remember to)\s+/i, '')
        .replace(/^(?:to|for|:)\s*/i, '')
        .replace(/[.!?]+$/, '')
        .trim()

      if (!title) return null
      return { title, priority, dueDate }
    })
    .filter(Boolean)
}
