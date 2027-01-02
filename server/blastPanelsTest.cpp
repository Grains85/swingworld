#include "../unreal/Source/SwingworldHQ/HqBlastPanels.h"
#include <cassert>
struct Vec { double X,Y,Z; };
struct Cube { Vec Start; Vec Size{1,1,1}; bool bKeep=false, bBurst=false; };
int main()
{
    Cube cells[] = {{{0,0,0}},{{1,0,0}},{{1,1,0}},{{2,2,0}},{{3,2,0}},{{1,1,2}}};
    cells[4].bKeep=true;
    cells[5].bBurst=true;
    int groups=0;
    HqBlastPanels::Group(cells,6,4,[&](const auto& ids){
        assert(ids.size()==3);
        for (int i:ids) assert(i<3);
        ++groups;
    });
    assert(groups==1);
    std::vector<Cube> wall;
    for(int x=-12;x<12;x++) for(int y=0;y<16;y++) wall.push_back({{double(x),double(y),0}});
    std::vector<int> seen(wall.size());
    HqBlastPanels::Group(wall,int(wall.size()),3.8,[&](const auto& ids){
        assert(ids.size()<=32);
        for(int i:ids) assert(++seen[i]==1);
    });
    int grouped=0;
    for(int n:seen) grouped+=n;
    assert(grouped>360);
}
