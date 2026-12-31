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
    b.Reset(85);
    frames(11, 22);
    assert(b.Percentage == 85);
    frames(1, 21);
    assert(b.Percentage == 80);
    frames(40, 13.6f);
    assert(b.Percentage == 75);
    frames(400, 11.7f);
    assert(b.Percentage == 75);
    frames(11, 19);
    frames(1, 12, false);
    frames(1, 19);
    assert(b.Percentage == 75);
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
