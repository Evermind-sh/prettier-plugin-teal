-- Parses Teal source with tl's own lexer and parser and prints it as JSON for the Prettier plugin:
--
--   lua parse.lua <path to tl.lua> [filename] [source file] < file.tl
--
-- Output: { "ast": <statements node>, "tokens": [{ "tk", "kind", "x", "y" }], "comments": [{ "text", "x", "y", "tok" }] }.
-- tl's AST drops some source detail (argument names in function types, enum order, `type X = record` vs `record X`),
-- so the printer reads those back from the tokens by position. A syntax error prints `file:line:col: message` to
-- stderr and exits 1.
--
-- Runs under LuaJIT or Lua 5.1 to 5.4, from any directory.

-- tl calls table.move, which Lua 5.1 lacks (tl gets it from the optional compat53 rock there). The same semantics as
-- Lua 5.3's, overlapping ranges included.
if not table.move then
	table.move = function(a1, f, e, t, a2)
		a2 = a2 or a1
		if e >= f then
			if t > e or t <= f or a1 ~= a2 then
				for i = 0, e - f do
					a2[t + i] = a1[f + i]
				end
			else
				for i = e - f, 0, -1 do
					a2[t + i] = a1[f + i]
				end
			end
		end
		return a2
	end
end

local tl = dofile(assert(arg[1], "usage: parse.lua <tl.lua> [filename] [source file]"))

-- Fields that are back-references, bookkeeping or checker state rather than syntax.
local SKIP = {
	f = true,
	typeid = true,
	if_parent = true,
	unattached_comments = true,
	comments = true,
	field_comments = true,
	meta_field_comments = true,
	constnum = true,
	conststr = true,
}

local escapes =
	{ ['"'] = '\\"', ["\\"] = "\\\\", ["\b"] = "\\b", ["\f"] = "\\f", ["\n"] = "\\n", ["\r"] = "\\r", ["\t"] = "\\t" }

local function str(s)
	return '"' .. s:gsub('[%c"\\]', function(c)
		return escapes[c] or ("\\u%04x"):format(c:byte())
	end) .. '"'
end

local encode

-- Name-keyed maps, whose keys are source names (a record field called `f` is not a filename).
local MAPS = { fields = true, meta_fields = true, enumset = true }

local function encode_table(t, stack, is_map)
	if stack[t] then
		return "null"
	end
	stack[t] = true
	local n = #t
	local keys = {}
	for k in pairs(t) do
		if type(k) == "string" and (is_map or not SKIP[k]) then
			keys[#keys + 1] = k
		end
	end
	table.sort(keys)
	local items = {}
	if n > 0 then
		for i = 1, n do
			items[i] = encode(t[i], stack)
		end
	end
	local out
	if #keys == 0 and n > 0 then
		out = "[" .. table.concat(items, ",") .. "]"
	else
		local parts = {}
		for _, k in ipairs(keys) do
			parts[#parts + 1] = str(k) .. ":" .. encode(t[k], stack, not is_map and MAPS[k])
		end
		if n > 0 then
			parts[#parts + 1] = '"@":[' .. table.concat(items, ",") .. "]"
		end
		out = "{" .. table.concat(parts, ",") .. "}"
	end
	stack[t] = nil
	return out
end

function encode(v, stack, is_map)
	local tv = type(v)
	if tv == "table" then
		return encode_table(v, stack, is_map)
	elseif tv == "string" then
		return str(v)
	elseif tv == "number" then
		if v ~= v or v == math.huge or v == -math.huge then
			return "null"
		end
		return ("%.17g"):format(v)
	elseif tv == "boolean" then
		return tostring(v)
	end
	return "null"
end

local function parse(source, filename)
	local tokens, lex_errs = tl.lex(source, filename)
	local errs = {}
	for _, e in ipairs(lex_errs or {}) do
		errs[#errs + 1] = e
	end
	local ast = tl.parse_program(tokens, errs, filename)
	if #errs > 0 then
		local messages = {}
		for _, e in ipairs(errs) do
			messages[#messages + 1] = ("%s:%d:%d: %s"):format(filename, e.y or 0, e.x or 0, e.msg)
		end
		error(table.concat(messages, "\n"), 0)
	end

	local toks, comments = {}, {}
	for i, t in ipairs(tokens) do
		for _, c in ipairs(t.comments or {}) do
			-- `tok` is the 0-based index of the token the comment precedes
			comments[#comments + 1] = ('{"text":%s,"x":%d,"y":%d,"tok":%d}'):format(str(c.text), c.x, c.y, i - 1)
		end
		toks[i] = ('{"tk":%s,"kind":%s,"x":%d,"y":%d}'):format(str(t.tk), str(t.kind), t.x, t.y)
	end

	return table.concat({
		'{"ast":',
		encode(ast, {}),
		',"tokens":[',
		table.concat(toks, ","),
		'],"comments":[',
		table.concat(comments, ","),
		"]}"
	})
end

-- Byte lengths allow embedded newlines and avoid waiting for EOF between requests.
if arg[2] == "--worker" and not arg[3] then
	while true do
		local header = io.read("*l")
		if not header then break end
		local n, m = header:match("^(%d+) (%d+)$")
		local function read(size)
			return size == "0" and "" or assert(io.read(tonumber(size)))
		end
		local name = read(n)
		local ok, result = pcall(parse, read(m), name)
		io.write(ok and result or str(tostring(result)), "\n")
		io.flush()
	end
end

-- arg[2] names the file in errors; arg[3], when given, is where to read the text (the plugin's temporary copy),
-- and stdin otherwise.
local filename = arg[2] or "stdin.tl"
local source
if arg[3] then
	local f = assert(io.open(arg[3], "rb"))
	source = f:read("*a")
	f:close()
else
	source = io.read("*a")
end

local ok, result = pcall(parse, source, filename)
if not ok then
	io.stderr:write(result, "\n")
	os.exit(1)
end
io.write(result, "\n")
