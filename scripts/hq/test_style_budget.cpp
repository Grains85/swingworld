#include "../../unreal/Source/SwingworldHQ/HqStyleBudget.h"
#include <initializer_list>
#include <cassert>

int main()
{
    FHqStyleBudget b;
    auto frames = [&](int count, float ms, bool active = true) {
        while (count--) b.Sample(ms, active);
    };
    frames(400, 18);
    assert(b.Percentage == 0);
    for (int cap : {85, 78}) {
        b.Reset(cap);
        frames(40, 19, false);
        frames(39, 10);
        frames(1, 25);
        assert(b.Percentage == cap);
        frames(40, 16);
        assert(b.Percentage == cap - 5);
        frames(500, 19);
        assert(b.Percentage == 60);
        frames(239, 10);
        assert(b.Percentage == 60);
        frames(1, 10);
        assert(b.Percentage == 62);
        frames(3600, 10);
        assert(b.Percentage == cap);
    }
}
