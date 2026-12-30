--- A module whose comments sit in every place the printer has to keep them.
--  The formatter keeps every word of every comment, in order.

local M = {} -- the module table

--[[
  A long comment block,
  kept   exactly   as written.
]]

-- Before a function.
function M.greet(name: string --[[ who ]], loud?: boolean): string
	-- Inside, before the first statement.
	local text = "hello, " .. name -- trailing
	if loud then -- shout
		text = text:upper()
	else -- whisper
		text = text:lower()
	end
	-- Before the end of the block.
	return text
end

local config = { -- after the brace
	width = 120, -- the print width
	-- before an item
	tabs = true,
	-- dangling before the closing brace
}

M.config = config

-- A comment long enough that the formatter has to reflow it: it runs well past the print width of one hundred and twenty columns, so it is filled onto more lines.
return M
