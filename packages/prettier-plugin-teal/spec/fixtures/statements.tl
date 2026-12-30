local record Item
	name: string
	count: integer
	price: number
end

local inventory: {Item} = {
	{ name = "apple", count = 3, price = 0.5 },
	{ name = "pear", count = 0, price = 0.75 },
	{ name = "plum", count = 12, price = 0.25 },
}



local function total(items: {Item}): number
	local sum = 0.0
	for _, item in ipairs(items) do
		if item.count > 0 and item.price > 0 then
			sum = sum + item.count * item.price
		end
	end
	return sum
end

local function find(items: {Item}, name: string): Item | nil
	local i = 1
	while i <= #items do
		local it = items[i]
		if it.name == name then return it end
		i = i + 1
	end
	return nil
end

local function countdown(n: integer): {integer}
	local out: {integer} = {}
	repeat
		out[#out + 1] = n
		n = n - 1
	until n < 0
	for k = 10, 1, -2 do out[#out + 1] = k end
	return out
end

local describe_item = function(item: Item): string
	return ("%s x%d at %.2f each, %.2f in all, %s"):format(item.name, item.count, item.price, item.count * item.price, item.count > 0 and "in stock" or "sold out")
end

local ok, err = pcall(function()
	error("boom")
end)

do
	local label <const> = "scoped"
	print(label, ok, err, total(inventory), find(inventory, "pear"), #countdown(3), describe_item(inventory[1]))
end

goto done
::done::
