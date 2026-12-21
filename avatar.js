(function () {
  'use strict';

  // Horizontal sections of a sculpted bust, from the crown downwards.
  // Each entry contains elevation, half width, half depth and depth offset.
  const body = [
    [0,.012,.018,-.025],[.035,.115,.12,-.025],[.09,.177,.183,-.025],
    [.16,.207,.207,-.025],[.245,.213,.208,-.025],[.31,.211,.20,-.012],
    [.37,.202,.194,-.007],[.44,.184,.185,.005],[.50,.16,.162,.009],
    [.555,.123,.135,.023],[.594,.08,.107,.035],
    [.607,.115,.128,-.028],[.67,.115,.139,-.048],[.73,.133,.147,-.045],
    [.79,.201,.161,-.035],[.844,.348,.178,-.027],[.89,.446,.191,-.025],
    [.95,.48,.2,-.025],[1.03,.46,.214,-.022],[1.12,.421,.218,-.018],
    [1.22,.398,.202,-.026],[1.34,.36,.175,-.025],[1.45,.32,.163,-.016],
    [1.57,.308,.167,-.007],[1.69,.321,.174,0],[1.81,.345,.177,.003],
    [1.92,.35,.177,0]
  ];
  const arm = [
    [.872,.359,.023,.038,-.035],[.91,.398,.07,.1,-.026],
    [.99,.426,.102,.134,-.018],[1.09,.452,.104,.134,-.022],
    [1.20,.468,.086,.11,-.028],[1.32,.488,.079,.106,-.034],
    [1.45,.507,.06,.077,-.041],[1.52,.51,.061,.069,-.038],
    [1.62,.516,.076,.077,-.012],[1.77,.523,.065,.067,.012],
    [1.92,.527,.045,.055,.04]
  ];
  const yaw = -.43, cos = Math.cos(yaw), sin = Math.sin(yaw);
  const spots = [
    {key:'sleep',text:'Sono',x:-.112,y:.28,z:.16,side:-1,level:.19},
    {key:'water',text:'Hidratação',x:.15,y:1.08,z:.17,side:1,level:.42},
    {key:'steps',text:'Movimento',x:-.42,y:1.19,z:.07,side:-1,level:.72}
  ];
  function section(rows, y) {
    let i = 1;
    while (i < rows.length - 1 && rows[i][0] < y) i++;
    const a = rows[i - 1], b = rows[i], t = (y-a[0])/(b[0]-a[0]);
    return a.slice(1).map((n,k) => n + (b[k+1]-n)*t);
  }
  function bell(x,y,cx,cy,wx,wy) {
    return Math.exp(-(((x-cx)/wx)**2 + ((y-cy)/wy)**2));
  }
  function detail(x,y) {
    const u = Math.abs(x);
    if (y < .605) {
      // Eye sockets, brow, cheek, nasal ridge, lips and chin.
      return -.030*bell(u,y,.087,.31,.052,.03)
        + .031*bell(u,y,.080,.277,.067,.023)
        + .027*bell(u,y,.122,.356,.061,.044)
        + .055*bell(x,y,0,.34,.026,.082)
        + .069*bell(x,y,0,.386,.033,.032)
        + .030*bell(u,y,.031,.388,.019,.022)
        - .019*bell(u,y,.025,.403,.024,.012)
        + .02*bell(x,y,0,.443,.067,.013)
        - .016*bell(x,y,0,.455,.072,.005)
        + .021*bell(x,y,0,.467,.064,.013)
        + .032*bell(x,y,0,.532,.083,.032);
    }
    return .034*bell(u,y,.21,1.005,.145,.12)
      + .022*bell(u,y,.225,.867-.06*u,.15,.022)
      - .017*bell(x,y,0,1.12,.028,.23)
      + .019*bell(u,y,.104,1.31,.082,.13)
      + .015*bell(u,y,.09,.736,.036,.077);
  }
  function project(x,y,z) { return {x:x*cos+z*sin,y:y+.045*z,z:z*cos-x*sin}; }

  function buildMesh() {
    const strips = [];
    function sweep(lo,hi,n,m,vertex) {
      let prev;
      for (let i=0;i<=n;i++) {
        const y = lo+(hi-lo)*i/n;
        const ring = [];
        for (let j=0;j<m;j++) ring.push(vertex(y,2*Math.PI*j/m));
        if (prev) for (let j=0;j<m;j++) {
          const k = (j+1)%m;
          const a=prev[j], b=prev[k], c=ring[k], d=ring[j];
          const ux=b.x-a.x, uy=b.y-a.y, uz=b.z-a.z;
          const vx=d.x-a.x, vy=d.y-a.y, vz=d.z-a.z;
          const nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx;
          if (nz <= 0) continue;
          const len=Math.hypot(nx,ny,nz) || 1;
          const illumination=Math.max(0,(-.62*nx-.30*ny+.70*nz)/len);
          const rim=Math.pow(1-nz/len,1.5);
          const light=Math.min(1,.07+illumination*.69+rim*.41);
          strips.push({a,b,c,d,depth:(a.z+b.z+c.z+d.z)/4,light,row:i,col:j});
        }
        prev=ring;
      }
    }
    sweep(0,1.92,145,102,(y,t)=>{
      const [w,h,offset]=section(body,y);
      const x=w*Math.sin(t), front=Math.cos(t);
      let z=h*front+offset;
      if(front>0) z+=detail(x,y)*Math.min(1,front*2);
      const drape = y < .61
        ? -.014*bell(Math.abs(x),y,.087,.29,.052,.084)
        : .029*bell(Math.abs(x),y,.19,1.055,.14,.17)
          - .019*bell(x,y,0,.87,.11,.063);
      return project(x,y+drape*Math.max(0,front),z);
    });
    for (const sign of [-1,1]) {
      sweep(.872,1.92,72,40,(y,t)=>{
        const [offset,w,h,z]=section(arm,y);
        return project(sign*offset+w*Math.sin(t),y,z+h*Math.cos(t));
      });
      sweep(.282,.429,18,28,(y,t)=>{
        const thickness=Math.sqrt(Math.max(0,1-((y-.3555)/.0735)**2));
        return project(sign*.197+.026*thickness*Math.sin(t),y,-.025+.043*thickness*Math.cos(t));
      });
    }
    return strips.sort((a,b)=>a.depth-b.depth);
  }

  let cachedMesh;
  function mount(host, options={}) {
    const frame=document.createElement('div');
    frame.className='care-avatar';
    const canvas=document.createElement('canvas');
    canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label','Gêmeo digital em uma malha de pontos. Os arcos mostram o progresso das metas do dia.');
    frame.append(canvas);
    host.replaceChildren(frame);
    const state=options.state || {};
    const record=(state.records || []).find(r=>r.date===(options.selectedDate || window.CareData?.today?.()));
    const profile=state.profile || {};
    const values={steps:profile.goalSteps,sleep:profile.goalSleep,water:profile.goalWater};
    const selected=options.selected;
    const progress = record ? spots.reduce((sum, spot) =>
      sum + Math.min(1, record[spot.key] / values[spot.key]), 0) / spots.length : 0;
    const buttons=spots.map(spot=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='av-pin';

      const ratio = record ? Math.round(100*record[spot.key]/(values[spot.key] || 1)) : null;
      const label = 'Explorar '+spot.text.toLocaleLowerCase('pt-BR');
      const amount = document.createElement('small');
      amount.textContent = ratio === null ? 'Sem registro' : ratio + '%';
      button.append(document.createTextNode(spot.text),amount);
      button.setAttribute('aria-label', label + (ratio === null ? ', sem registro' : ', '+ratio+'% da meta'));
      button.setAttribute('aria-pressed', String(spot.key===selected));
      button.title = ratio === null ? label : spot.text+' · '+ratio+'% da meta';
      button.onclick=()=>options.onSelect?.(spot.key);
      frame.append(button);
      return button;
    });
    let lastSize;
    function draw() {
      const width=frame.clientWidth, height=frame.clientHeight;
      const size = [width,height,window.devicePixelRatio].join('/');
      if (!width || !height || size === lastSize) return;
      lastSize = size;
      const scale=Math.min(height*.61,width*.46), cx=width*.5, top=height*.055;
      const dpr=Math.min(window.devicePixelRatio || 1,2);
      canvas.width=Math.round(width*dpr);
      canvas.height=Math.round(height*dpr);
      const ctx=canvas.getContext('2d');
      if (!ctx) return;
      ctx.scale(dpr,dpr);
      const glow=ctx.createRadialGradient(cx,height*.48,0,cx,height*.51,scale*.96);
      glow.addColorStop(0,'rgba(120,164,113,.23)');
      glow.addColorStop(1,'rgba(120,164,113,0)');
      ctx.fillStyle=glow;
      ctx.fillRect(0,0,width,height);
      ctx.save();
      ctx.translate(cx,top);
      ctx.scale(scale,scale);
      if (!cachedMesh) cachedMesh=buildMesh();
      for (const {a,b,c,d,light,row,col} of cachedMesh) {
        const shade=Math.round(light*(15+progress*10));
        ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.lineTo(c.x,c.y);ctx.lineTo(d.x,d.y);ctx.closePath();
        ctx.fillStyle='rgb('+(30+shade)+','+(60+shade)+','+(44+shade)+')';
        ctx.fill();
        ctx.strokeStyle='rgba(184,220,164,'+(.11+light*(.35+progress*.38))+')';
        ctx.lineWidth=(row%3===0?.65:.35)/scale;
        ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
        if(col%4===0) {
          ctx.strokeStyle='rgba(163,204,150,'+(.08+light*.20)+')';
          ctx.lineWidth=.45/scale;
          ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(d.x,d.y);ctx.stroke();
        }
        const radius=(.32+.53*light)/scale;
        ctx.fillStyle='rgba(219,243,192,'+(.23+(.39+.38*progress)*light)+')';
        ctx.fillRect(a.x-radius*.5,a.y-radius*.5,radius,radius);
      }
      ctx.restore();
      const fade=ctx.createLinearGradient(0,height*.85,0,height);
      fade.addColorStop(0,'rgba(0,0,0,0)');fade.addColorStop(1,'rgba(0,0,0,.98)');
      ctx.globalCompositeOperation='destination-out';ctx.fillStyle=fade;ctx.fillRect(0,0,width,height);
      ctx.globalCompositeOperation='source-over';
      spots.forEach((spot,i)=>{
        const button=buttons[i], active=spot.key===selected;
        button.setAttribute('aria-pressed',String(active));
        const p=project(spot.x,spot.y,spot.z), x=cx+p.x*scale, y=top+p.y*scale;
        const margin=button.offsetWidth/2+5;
        const bx=Math.max(margin,Math.min(width-margin,cx+spot.side*Math.min(width*.34,scale*1.05)));
        const by=height*spot.level;
        button.style.left=bx+'px';button.style.top=by+'px';
        const end=bx-spot.side*button.offsetWidth*.47;
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(end-x)*.52,by);ctx.lineTo(end,by);
        ctx.strokeStyle=active?'#d4e9ac':'rgba(196,220,186,.58)';ctx.lineWidth=.85;ctx.stroke();
        ctx.beginPath();ctx.arc(x,y,3,0,Math.PI*2);ctx.fillStyle=active?'#e5f7ba':'#c6d9b7';ctx.fill();
        ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.strokeStyle='rgba(215,237,191,.36)';ctx.stroke();
        const progress=Math.max(0,Math.min(1,Number(record?.[spot.key] || 0)/(values[spot.key] || 1)));
        if(progress>0) {
          ctx.beginPath();ctx.arc(x,y,7,-Math.PI/2,-Math.PI/2+progress*2*Math.PI);
          ctx.strokeStyle='#dcf7b6';ctx.lineWidth=1.45;ctx.stroke();
        }
      });
    }
    draw();
    const observer=window.ResizeObserver ? new ResizeObserver(draw) : null;
    observer?.observe(frame);
    if (!observer) window.addEventListener('resize',draw);
    return ()=>{observer?.disconnect();window.removeEventListener('resize',draw);};
  }
  window.CareAvatar={mount};
})();
