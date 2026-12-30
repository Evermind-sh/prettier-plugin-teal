-- Records, interfaces, enums and generics: the declarations whose source detail tl's AST drops.
local enum Direction
	"north"
	"east"
	"south"
	"west"
end

local interface Shape
	area: function(self: Shape): number
end

local record Point
	x: number -- across
	y: number -- down
	-- how far from the origin
	length: function(self: Point): number
end

local record Rect is Shape
	origin: Point
	width: number
	height: number
	tags: {string: boolean}
	metamethod __tostring: function(self: Rect): string
end

local record Stack<T>
	items: {T}
	push: function(self: Stack<T>, item: T)
	pop: function(self: Stack<T>): T | nil
	each: function(self: Stack<T>, visit: (function(item: T, index: integer): boolean))
end

local type Handler = function(event: string, payload?: {string: any}): boolean, string

function Rect:area(): number
	return self.width * self.height
end

local function new_stack<T>(): Stack<T>
	local s: Stack<T> = { items = {} }
	return s
end

local function turn(d: Direction): Direction
	if d == "north" then return "east" elseif d == "east" then return "south" elseif d == "south" then return "west" end
	return "north"
end

return {
	Point = Point,
	Rect = Rect,
	new_stack = new_stack,
	turn = turn,
}
